// Run with repository dev dependencies. The release build uses the dependencies in website/package.json.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import ts from "typescript";
import { ids, locales } from "../shared/i18n/resolve.mjs";
import { parseGuide } from "./guides.mjs";

const read = file => readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
const name = id => id === "en" ? "README.md" : "README." + locales[id].tag + ".md";
const revision = source => createHash("sha256").update(source).digest("hex").slice(0, 16);
const revisions = "website/guide-revisions.json";
const sharedFiles = ["locales.mjs", "resolve.mjs"];
const snapshot = "website/locale-revisions.json";
const sharedRevisions = () => Object.fromEntries(sharedFiles.map(file =>
  [file, revision(read("shared/i18n/" + file))]));

export function parseLocale(source, path) {
  const copy = JSON.parse(source);
  function visit(node) {
    if (ts.isObjectLiteralExpression(node)) {
      const keys = new Set();
      for (const property of node.properties) {
        const key = property.name.text;
        assert.ok(!keys.has(key), path + ": duplicate key " + key);
        keys.add(key);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ts.parseJsonText(path, source));
  return copy;
}

export function validateCopy(copy, english, id, path = "") {
  if (typeof english === "string") {
    assert.ok(typeof copy === "string" && copy.trim(), id + path + " missing text");
    assert.deepEqual(copy.match(/\{\w+\}/g)?.sort(), english.match(/\{\w+\}/g)?.sort(), id + path);
    if (id !== "en" && english.length > 30) assert.notEqual(copy, english, id + path + " untranslated");
    return;
  }
  assert.ok(copy && typeof copy === "object", id + path);
  if (path === "/demo/items") {
    const forms = new Intl.PluralRules(locales[id].tag).resolvedOptions().pluralCategories;
    assert.deepEqual(Object.keys(copy).sort(), forms.sort(), id + path);
    for (const key of forms) validateCopy(copy[key], english.other, id, path + "/" + key);
    return;
  }
  assert.equal(Array.isArray(copy), Array.isArray(english), id + path);
  assert.deepEqual(Object.keys(copy).sort(), Object.keys(english).sort(), id + path);
  for (const key of Object.keys(english)) validateCopy(copy[key], english[key], id, path + "/" + key);
}

export function validateDocs() {
  assert.deepEqual(JSON.parse(read(snapshot)), sharedRevisions(),
    "Run node website/validate.mjs --snapshot after reviewing shared locale changes");
  const files = readdirSync("website/guides/en").sort();
  const english = parseLocale(read("website/locales/en.json"), "en.json");
  const baseline = JSON.parse(read(revisions));
  const stale = [];
  assert.deepEqual(Object.keys(baseline).sort(), files);
  for (const id of ids) {
    const path = "website/locales/" + id + ".json";
    const copy = parseLocale(read(path), path);
    validateCopy(copy, english, id);
    assert.ok(!copy.site.hero.includes("|"), id + " obsolete line break");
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
      for (const [, link] of markdown.matchAll(/\]\(([^\s)#]+)(?:#[^)]*)?\)/g)) {
        if (!link.includes(":")) assert.ok(existsSync(dir + link), filename + " → " + link);
      }
    }
    assert.deepEqual(readdirSync("website/guides/" + id).sort(), files, id);
    for (const file of files) {
      const source = read("website/guides/en/" + file);
      const path = "website/guides/" + id + "/" + file;
      const body = read(path);
      const guide = parseGuide(body, path);
      assert.ok(guide.title && guide.intro && guide.toc.length >= 3, path);
      if (id !== "en") {
        if (revision(source) !== baseline[file][id]) stale.push(path);
        assert.notEqual(body, source, path);
        const commands = text => text.match(/```[\s\S]*?```/g) ?? [];
        assert.deepEqual(commands(body), commands(source), path + " command differs");
      }
    }
  }
  assert.deepEqual(stale, [], "Review changed source guides before advancing their revisions: " + stale.join(", "));
}

// Acknowledge one reviewed translation at a time.
if (process.argv[2] === "--snapshot") {
  writeFileSync(snapshot, JSON.stringify(sharedRevisions(), null, 2) + "\n");
} else if (process.argv[2] === "--review") {
  const [, , , id, file] = process.argv;
  assert.ok(ids.includes(id) && id !== "en");
  const snapshot = JSON.parse(read(revisions));
  assert.ok(readdirSync("website/guides/en").includes(file));
  parseGuide(read("website/guides/" + id + "/" + file), file);
  (snapshot[file] ??= {})[id] = revision(read("website/guides/en/" + file));
  writeFileSync(revisions, JSON.stringify(snapshot, null, 2) + "\n");
}
