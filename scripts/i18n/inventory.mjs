// A review queue, not a count of untranslated strings. No user data or generated output.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { legacy, legacyCatalog } from "./catalog.mjs";

const domains = { src: "drive", functions: "public", website: "website", extension: "extension" };
const dictionaries = Object.fromEntries(legacy.map(([file, variable]) =>
  [file, Object.keys(legacyCatalog(file, variable).en).length]));
const files = [];
const totals = {};
function inventory(root, directories, sponsor = false) {
  const paths = execFileSync("git", ["ls-files", "-z", "--", ...directories],
    { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
  for (const path of paths) {
    if (!/\.(?:tsx?|m?js|html)$/.test(path) || path in dictionaries ||
        /(__tests__|\.test\.|\.d\.ts$|\/vendor\/|extension\/i18n.js)/.test(path)) continue;
    const domain = sponsor ? "sponsor" : domains[path.split("/")[0]];
    const candidates = [];
    const lines = readFileSync(join(root, path), "utf8").split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (/^\s*(?:\/\/|\*|\/\*)/.test(line)) continue;
      if (/\p{Script=Han}|navigator\.language|\bgetLang\(|\b(?:lang|language)\s*===?\s*["']zh/u.test(line))
        candidates.push(index + 1);
    }
    if (!candidates.length) continue;
    const summary = totals[domain] ??= { files: 0, lines: 0 };
    summary.files++;
    summary.lines += candidates.length;
    files.push({ domain, path, candidates });
  }
}
inventory(".", Object.keys(domains));
if (process.argv[2]) inventory(resolve(process.argv[2]), ["src", "worker"], true);
const directory = "redesign-artifacts/i18n";
mkdirSync(directory, {recursive: true});
writeFileSync(directory + "/inventory.json", JSON.stringify({dictionaries, totals, files}, null, 2) + "\n");
console.log({ dictionaries, totals });
