import { useEffect, useMemo, useRef, useState } from "react";
import collapsible from "./generated/collapsible.html?raw";
import dialog from "./generated/dialog.html?raw";
import assets from "./generated/assets.json";

const examples = { collapsible, dialog };
const modulePromises = new Map<string, Promise<void>>();

function loadModule(src: string) {
  // Only called from an effect: component modules must never execute in SSR.
  let promise = modulePromises.get(src);
  if (!promise) {
    promise = new Promise<void>((resolve, reject) => {
      const existing = document.head.querySelector<HTMLScriptElement>(
        `script[type="module"][src="${CSS.escape(src)}"]`,
      );
      if (existing?.dataset.inlineExampleLoaded === "true") {
        resolve();
        return;
      }
      const script = document.createElement("script");
      script.type = "module";
      script.src = src;
      script.dataset.inlineExampleModule = "";
      script.onload = () => {
        script.dataset.inlineExampleLoaded = "true";
        resolve();
      };
      script.onerror = () => {
        modulePromises.delete(src);
        reject(new Error("Unable to load the component preview"));
      };
      document.head.append(script);
    });
    modulePromises.set(src, promise);
  }
  return promise;
}

function loadModules(name: keyof typeof examples) {
  return Promise.all(assets.modules[name].map(loadModule));
}

export function InlineExample({
  name,
  instanceId,
}: {
  name: keyof typeof examples;
  instanceId: string;
}) {
  if (!/^[a-z][a-z0-9-]*$/.test(instanceId)) {
    throw new Error("Use a unique lowercase instanceId, such as hero-bookings");
  }

  const container = useRef<HTMLDivElement>(null);
  const [loadedName, setLoadedName] = useState<keyof typeof examples | null>(
    null,
  );
  const [failedName, setFailedName] = useState<keyof typeof examples | null>(
    null,
  );
  const ready = loadedName === name;
  const failed = failedName === name;
  // Trusted, build-time HTML only. The same ID replacement runs on the server
  // and client; separate placements must supply different instance IDs.
  const markup = useMemo(
    () => ({ __html: examples[name].replaceAll("__INSTANCE__", instanceId) }),
    [name, instanceId],
  );

  useEffect(() => {
    let active = true;
    const element = container.current;
    void loadModules(name).then(
      () => {
        if (active) setLoadedName(name);
      },
      () => {
        if (active) setFailedName(name);
      },
    );
    return () => {
      active = false;
      // Close this preview's modal when React removes it during navigation.
      // The library's observer then restores the page's scroll state.
      element
        ?.querySelectorAll<HTMLElement & { open?: boolean }>("ui-dialog")
        .forEach((modal) => {
          if (modal.open) modal.open = false;
        });
    };
  }, [name]);

  return (
    <div>
      <div
        ref={container}
        className="sa-inline-example"
        inert={!ready}
        aria-busy={!ready && !failed}
        dangerouslySetInnerHTML={markup}
      />
      {failed && (
        <p role="status">The preview could not load. Refresh to try again.</p>
      )}
    </div>
  );
}
