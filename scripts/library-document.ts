import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

// The extension HTML is the only entry list. Keep script order and classic
// script scope, but let Vite fingerprint each asset for the web deployment.
export function libraryDocument(): Plugin {
  const id = "virtual:davflare-library";
  let production = false;
  return {
    configResolved(config) {
      production = config.command === "build";
    },
    name: "davflare-library",
    resolveId(source) {
      if (source === id) return "\0" + id;
    },
    load(source) {
      if (source !== "\0" + id) return;
      const file = resolve("extension/bookmarks.html");
      this.addWatchFile(file);
      const imports: string[] = [];
      let template = readFileSync(file, "utf8").replace(
        /<script[^>]*src="(?:startRoute|credentials|drive\/drive|sponsorUi)\.js"><\/script>/g,
        "",
      );
      // Keep theme initialization in the head. Ship the ordered body scripts
      // as one classic asset so loading the frame needs only one round trip.
      if (production) {
        const scripts: string[] = [];
        template = template.replace(
          /<script src="([\w./-]+\.js)"><\/script>/g,
          (tag, path) => {
            if (path === "theme.js") return tag;
            const asset = resolve("extension", path);
            this.addWatchFile(asset);
            scripts.push(readFileSync(asset, "utf8"));
            return "";
          },
        );
        const ref = this.emitFile({
          type: "asset",
          name: "bookmark-library.js",
          source: scripts.join("\n;\n"),
        });
        imports.push("const asset0 = import.meta.ROLLUP_FILE_URL_" + ref + ";");
        template = template.replace(
          "</body>",
          '<script src="@@asset0@@"></script></body>',
        );
      }
      template = template.replace(
        /(src|href)="([\w./-]+\.(?:css|js|png))"/g,
        (_, attr, path) => {
          const key = "asset" + imports.length;
          imports.push(
            "import " + key + ' from "/extension/' + path + '?url&no-inline";',
          );
          return attr + '="@@' + key + '@@"';
        },
      );
      return (
        imports.join("\n") +
        "\nexport default " +
        JSON.stringify(template).replace(/@@(asset\d+)@@/g, '" + $1 + "') +
        ";"
      );
    },
  };
}
