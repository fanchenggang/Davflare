import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ids, locales } from "../../shared/i18n/resolve.mjs";

const name = id => id === "en" ? "README.md" : "README." + locales[id].tag + ".md";
const read = path => readFileSync(path, "utf8");

for (const id of ids) {
  test(id + " README navigation, localized guides and extension links", () => {
    for (const dir of ["", "extension/"]) {
      const filename = dir + name(id);
      const markdown = read(filename);
      for (const other of ids) if (id !== other)
        assert.ok(markdown.includes("](" + name(other) + ")"), filename + " missing " + other);
      assert.ok(markdown.includes("https://davflare.com/sponsor/?lang=" + id), filename);
      if (dir === "") {
        assert.ok(markdown.includes("https://davflare.com" + locales[id].prefix + "demo/"), filename);
        assert.ok(markdown.includes("](extension/" + name(id) + ")"), filename);
      } else {
        assert.ok(markdown.includes("davflare-extension.zip") && markdown.includes("davflare-bookmark-newtab.zip"), filename);
        assert.ok(markdown.includes("extension-privacy"), filename);
      }
      const home = "https://davflare.com" + locales[id].prefix + "guides/";
      if (!dir) {
        assert.ok(markdown.includes("](https://davflare.com" + locales[id].prefix + "ai-drive/)"), filename);
        for (const slug of [
          "deploy-cloudflare-workers", "obsidian-remotely-save", "webdav-server", "webdav-bookmark-sync",
          "webdav-errors", "r2-storage-costs", "r2-vs-s3", "ai-file-organization",
        ])
          assert.ok(markdown.includes("](" + home + slug + "/)"), filename + " missing " + slug);
      }
      for (const [, link] of markdown.matchAll(/\]\(([^\s)#]+)(?:#[^)]*)?\)/g)) {
        if (link.startsWith("https://davflare.com/") && link.includes("/guides/"))
          assert.ok(link.startsWith(home), filename + " → " + link);
        if (!link.includes(":")) assert.ok(existsSync(dir + link), filename + " → " + link);
      }
    }
  });
}
