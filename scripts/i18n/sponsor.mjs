// Import a versioned snapshot into a separate Sponsor checkout only when explicitly requested.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const [, , mode, directory] = process.argv;
if (!["check", "sync"].includes(mode) || !directory)
  throw Error("Usage: node scripts/i18n/sponsor.mjs check|sync <sponsor checkout>");
const project = JSON.parse(readFileSync(resolve(directory, "package.json"), "utf8"));
if (project.name !== "davflare-sponsor") throw Error("Expected Davflare-Sponsor checkout");
const target = resolve(directory, "shared/i18n");
const files = ["locales.json", "cases.json", "resolve.mjs", "resolve.d.mts",
  "format.mjs", "format.d.mts", "contract.test.mjs"];
const read = file => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
if (mode === "sync") mkdirSync(target, {recursive: true});
for (const file of files) {
  const source = read(new URL("../../shared/i18n/" + file, import.meta.url));
  const copy = resolve(target, file);
  if (mode === "sync") writeFileSync(copy, source);
  if (!existsSync(copy) || read(copy) !== source) throw Error("Sponsor contract drift: " + file);
}
console.log("Sponsor contract matches (" + files.length + " files)");
