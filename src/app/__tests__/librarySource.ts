import { readFileSync } from "node:fs";
import { join } from "node:path";

// Keep the remaining legacy wiring assertions tied to the shipped script list.
export function librarySource(root: string) {
  const html = readFileSync(join(root, "bookmarks.html"), "utf8");
  return Array.from(html.matchAll(/<script src="(library\/[\w-]+\.js|bookmarksApp\.js)"/g),
    ([, file]) => readFileSync(join(root, file), "utf8")).join("\n");
}
