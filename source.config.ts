import {
  defineCollections,
  defineConfig,
  defineDocs,
  frontmatterSchema,
  metaSchema,
} from "fumadocs-mdx/config";
import { z } from "zod";

export const docs = defineDocs({
  dir: "content/docs",
  docs: {
    schema: frontmatterSchema.extend({
      // The page in ui-sdk's web components docs for the ui-sdk component a page's Tag Helper renders,
      // such as collapsible. Shows a ui-sdk badge next to the title that links to it.
      uiSdk: z.string().optional(),
      // Whether the page's Tag Helper renders a custom StellarAdmin.UI web component. Shows a
      // web component badge next to the title linking to the JavaScript & Interactivity docs.
      webComponent: z.boolean().optional(),
    }),
    postprocess: {
      includeProcessedMarkdown: true,
    },
    // `_include` files are MDX partials pulled in via <include>, not pages.
    // fumadocs-mdx's Vite codegen mangles `!` negation patterns (it prepends
    // "./", breaking import.meta.glob negation), so we exclude the partials with
    // positive, depth-scoped globs instead. Real docs live at
    // `ui/*.mdx` and `ui/components/*.mdx`; the `_include`
    // partials sit one level deeper and are therefore never matched. The admin
    // docs also nest a level deeper, in `admin/data-layouts/tables/` and
    // `admin/data-layouts/cards/`.
    files: ["*/*.{md,mdx}", "*/*/*.{md,mdx}", "admin/*/*/*.{md,mdx}"],
  },
  meta: {
    schema: metaSchema,
  },
});

export const blogPosts = defineCollections({
  type: "doc",
  dir: "content/blog",
  schema: frontmatterSchema.extend({
    author: z.string(),
    date: z.iso.date().or(z.date()),
  }),
});

// Flags a page whose content starts with text instead of a heading, so the page can add an
// "On this page" entry that jumps back to the top. A page that starts with a heading already has one.
function remarkHasIntro() {
  return (
    root: { children: { type: string }[] },
    file: { data: Record<string, unknown> },
  ) => {
    const first = root.children.find(
      (node) => node.type !== "yaml" && node.type !== "mdxjsEsm",
    );
    file.data.hasIntro = first !== undefined && first.type !== "heading";
  };
}

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [remarkHasIntro],
    valueToExport: ["hasIntro"],
  },
});
