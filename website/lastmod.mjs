import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const file = "website/lastmod.json";
const published = new Set();
const records = JSON.parse(readFileSync(file, "utf8"));
const date = process.argv.find(arg => arg.startsWith("--record-date="))?.slice(14);
if (date !== undefined && new Date(date).toISOString().slice(0, 10) !== date)
  throw Error("Expected --record-date=YYYY-MM-DD");

// Builds can be shallow checkouts. Track published copy and links, not checkout
// timestamps, verification tokens, CSS classes or a build-wide date.
export function fingerprint(html) {
  const body = html.match(/<main\b[\s\S]*?<\/main>/)[0];
  const text = body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const links = [...body.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]);
  const demo = html.match(/<script id="demo-copy"[^>]*>(.*?)<\/script>/)?.[1] ?? "";
  const metadata = html.match(/<title>.*?<\/title>|<meta name="description"[^>]*>/g);
  return createHash("sha256").update(JSON.stringify([metadata, text + demo, links])).digest("hex").slice(0, 16);
}

export function lastModified(path, html) {
  published.add(path);
  const hash = fingerprint(html);
  if (records[path]?.[1] === hash) return records[path][0];
  if (!date) throw Error("Review content for /" + path + " and run node website/build.mjs --record-date=YYYY-MM-DD");
  records[path] = [date, hash];
  return date;
}

export function saveDates() {
  // The published inventory also drives removal notifications to IndexNow.
  for (const path of Object.keys(records)) {
    if (published.has(path)) continue;
    if (!date) throw Error("Removed page /" + path + " needs a --record-date build");
    delete records[path];
  }
  if (!date) return;
  const lines = Object.entries(records).map(([path, [day, hash]]) =>
    '  ' + JSON.stringify(path) + ': ["' + day + '", "' + hash + '"]');
  writeFileSync(file, "{\n" + lines.join(",\n") + "\n}\n");
}
