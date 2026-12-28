import { readFileSync } from "node:fs";
import { ids, released } from "../shared/i18n/resolve.mjs";

// Draft pages must never land in the directory uploaded by wrangler.
const preview = process.argv.includes("--all-locales");
export const dest = preview ? "redesign-artifacts/i18n/site/" : "dist-site/";
export const languages = preview ? ids : released;
const dictionaries = new Map();
export function dictionary(id) {
  if (!ids.includes(id)) throw Error("Unknown locale: " + id);
  if (!dictionaries.has(id)) {
    const url = new URL("./locales/" + id + ".json", import.meta.url);
    dictionaries.set(id, JSON.parse(readFileSync(url, "utf8")));
  }
  return dictionaries.get(id);
}
