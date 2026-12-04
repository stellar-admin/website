// A small, website-only export experiment. Read existing Razor exports; never
// edit public/demo. Run after regenerating those exports to refresh this example.
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse, serialize } from "parse5";
import { parse as parseCss } from "postcss";

const root = new URL("../", import.meta.url);
const output = new URL("src/components/inline-example/generated/", root);
await mkdir(output, { recursive: true });

function visit(node, callback) {
  callback(node);
  for (const child of node.childNodes ?? []) visit(child, callback);
}

const modules = {};

for (const name of ["collapsible", "dialog"]) {
  const source = new URL(`public/demo/ui/${name}-intro.html`, root);
  const document = parse(await readFile(source, "utf8"));
  let preview;
  visit(document, (node) => {
    if (
      node.attrs?.some(
        (a) => a.name === "class" && a.value.split(/\s+/).includes("preview"),
      )
    )
      preview = node;
  });
  if (!preview) throw new Error(`Missing preview in ${source}`);

  // Remove demo-only centering/min-height wrappers, keeping component markup.
  const container = preview.childNodes.find((node) => node.tagName === "div");
  const ids = new Map();
  const componentModules = new Set();
  const scriptsToRemove = [];
  visit(container, (node) => {
    const id = node.attrs?.find((a) => a.name === "id");
    if (id) ids.set(id.value, `__INSTANCE__-${id.value}`);
  });
  visit(container, (node) => {
    if (node.tagName === "script") {
      const type = node.attrs?.find((a) => a.name === "type")?.value;
      const src = node.attrs?.find((a) => a.name === "src")?.value;
      const hasBody = (node.childNodes ?? []).some((child) =>
        child.value?.trim(),
      );
      if (
        type === "module" &&
        src &&
        /^\/demo\/ui\/assets\/[^/]+\.js$/.test(src) &&
        !hasBody
      ) {
        componentModules.add(src);
        scriptsToRemove.push(node);
        return;
      }
      throw new Error("Inline scripts need an explicit initializer");
    }
    for (const attr of node.attrs ?? []) {
      if (
        [
          "id",
          "for",
          "commandfor",
          "popovertarget",
          "aria-controls",
          "aria-labelledby",
          "aria-describedby",
        ].includes(attr.name)
      ) {
        attr.value = attr.value
          .split(/\s+/)
          .map((id) => ids.get(id) ?? id)
          .join(" ");
      }
      if (attr.name === "class" && name === "collapsible") {
        attr.value = attr.value.replace("w-[350px]", "w-full");
      }
      if (node.tagName === "img" && attr.name === "src")
        attr.value = "/demo/ui/assets/kyoto.jpg";
    }
  });
  for (const script of scriptsToRemove) {
    const siblings = script.parentNode?.childNodes;
    if (siblings) {
      const index = siblings.indexOf(script);
      if (index >= 0) siblings.splice(index, 1);
    }
  }
  if (componentModules.size === 0)
    throw new Error(`Expected at least one component module in ${source}`);
  modules[name] = [...componentModules];
  await writeFile(new URL(`${name}.html`, output), serialize(container));
}

const assetNames = await readdir(new URL("public/demo/ui/assets/", root));
for (const [name, srcs] of Object.entries(modules)) {
  for (const src of srcs) {
    const filename = src.slice("/demo/ui/assets/".length);
    if (!assetNames.includes(filename))
      throw new Error(`Missing exported module ${filename} for ${name}`);
  }
}
const stylesheet = assetNames.filter((name) =>
  /^stellar-admin\.[a-z0-9]+\.css$/.test(name),
);
if (stylesheet.length !== 1)
  throw new Error("Expected one exported stylesheet");
await writeFile(
  new URL("assets.json", output),
  JSON.stringify({ modules }, null, 2) + "\n",
);

// Parse the library stylesheet (the default theme). Scope top-level selectors; nested selectors retain
// their parent relationship. Namespace animation and Tailwind property names so
// their document-global registrations cannot change the website's own utilities.
const css = parseCss(
  await readFile(
    new URL(`public/demo/ui/assets/${stylesheet[0]}`, root),
    "utf8",
  ),
);
const wrapper = ".sa-inline-example";
const animations = new Map();
css.walkAtRules("keyframes", (rule) => {
  animations.set(rule.params, `sa-inline-${rule.params}`);
  rule.params = `sa-inline-${rule.params}`;
});
css.walkDecls((decl) => {
  decl.prop = decl.prop.replaceAll("--tw-", "--sa-inline-tw-");
  decl.value = decl.value.replaceAll("--tw-", "--sa-inline-tw-");
  if (decl.prop === "animation" || decl.prop === "animation-name") {
    decl.value = decl.value.replace(
      /[\w-]+/g,
      (word) => animations.get(word) ?? word,
    );
  }
});
css.walkAtRules("property", (rule) => {
  rule.params = rule.params.replaceAll("--tw-", "--sa-inline-tw-");
});
css.walkRules((rule) => {
  let ancestor = rule.parent;
  while (ancestor) {
    if (
      ancestor.type === "rule" ||
      (ancestor.type === "atrule" && ancestor.name.endsWith("keyframes"))
    )
      return;
    ancestor = ancestor.parent;
  }
  // The homepage supplies the surface around each example. Keep the document
  // background out of the fragment so it blends into its surrounding card.
  if (rule.selector === "body") {
    rule.walkDecls(/^background(?:-color)?$/, (decl) => decl.remove());
  }
  rule.selectors = rule.selectors.map((selector) => {
    if ([":root", ":host", "html", "body"].includes(selector)) return wrapper;
    if (selector === ":root:not(.dark)")
      return `${wrapper}:not(.dark):not(.dark *)`;
    if (selector === ".dark") return `:is(.dark ${wrapper}, ${wrapper}.dark)`;
    // Dark-mode component rules: the website's .dark is an ancestor of the wrapper.
    if (selector.startsWith(".dark "))
      return `:is(.dark ${wrapper}, ${wrapper}.dark) ${selector.slice(6)}`;
    // ui-sdk's modal scroll lock sets --scrollbar-width on html; scope it to pages with an example.
    if (selector === 'html[style*="--scrollbar-width"]')
      return `html[style*="--scrollbar-width"]:has(${wrapper})`;
    if (selector === "body:has(.sa-environment-banner)")
      return `${wrapper}:has(.sa-environment-banner)`;
    // These are the supported document selectors in the current theme. Fail on
    // newly introduced root selectors instead of silently exporting broken CSS.
    if (/:root|:host|(^|[\s>+~])(html|body)(?=$|[\s>+~.#[:])/.test(selector))
      throw new Error(`Review document selector: ${selector}`);
    return `:where(${wrapper}) ${selector}`;
  });
});
await writeFile(
  new URL("stellar-admin.css", output),
  `/* Generated by scripts/export-inline-example.mjs. */\n${css.toString()}`,
);
console.log(`Exported inline example to ${fileURLToPath(output)}`);
