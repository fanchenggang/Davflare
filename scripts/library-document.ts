import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

// The extension HTML is the only entry list. Keep script order and classic
// script scope, but let Vite fingerprint each asset for the web deployment.
export function libraryDocument(): Plugin {
  const id = "virtual:davflare-library";
  return {
    name: "davflare-library",
    resolveId(source) {
      if (source === id) return "\0" + id;
    },
    load(source) {
      if (source !== "\0" + id) return;
      const file = resolve("extension/bookmarks.html");
      this.addWatchFile(file);
      const imports: string[] = [];
      const template = readFileSync(file, "utf8")
        .replace(
          /<script[^>]*src="(?:startRoute|credentials|drive\/drive|sponsorUi)\.js"><\/script>/g,
          "",
        )
        .replace(
          /(src|href)="([\w./-]+\.(?:css|js|png))"/g,
          (_, attr, path) => {
            const key = "asset" + imports.length;
            imports.push(
              "import " +
                key +
                ' from "/extension/' +
                path +
                '?url&no-inline";',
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
