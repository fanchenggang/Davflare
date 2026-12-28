import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { ids, locales } from "../../shared/i18n/resolve.mjs";

function properties(node, file) {
  if (!node || !ts.isObjectLiteralExpression(node)) throw Error(file + ": expected an object");
  const entries = new Map();
  for (const item of node.properties) {
    if (!ts.isPropertyAssignment(item) || item.name.text === undefined)
      throw Error(file + ": expected a static key");
    const key = item.name.text;
    if (entries.has(key)) throw Error(file + ": duplicate " + key);
    entries.set(key, item.initializer);
  }
  return entries;
}

// JSON.parse alone silently accepts duplicate keys.
export function parseMessages(source, file) {
  const json = JSON.parse(source);
  const tree = ts.parseJsonText(file, source);
  for (const value of properties(tree.statements[0].expression, file).values()) {
    if (ts.isObjectLiteralExpression(value)) properties(value, file);
  }
  return json;
}

function checkKeys(actual, expected, path) {
  const missing = expected.filter(key => !actual.includes(key));
  const extra = actual.filter(key => !expected.includes(key));
  if (missing.length || extra.length)
    throw Error(path + ": missing [" + missing + "], extra [" + extra + "]");
}

function parameters(text, path) {
  if (typeof text !== "string" || !text.trim()) throw Error(path + ": empty or invalid message");
  return [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(",");
}

export function checkCatalog(catalog, name, languages = ids) {
  checkKeys(Object.keys(catalog), languages, name);
  const keys = Object.keys(catalog.en);
  if (!keys.length) throw Error(name + ": empty catalog");
  for (const id of languages) {
    const entries = catalog[id];
    checkKeys(Object.keys(entries), keys, name + "/" + id);
    for (const key of keys) {
      const path = [name, id, key].join("/");
      const base = catalog.en[key], value = entries[key];
      const plural = typeof base === "object" && base !== null;
      const expected = parameters(plural ? base.other : base, name + "/en/" + key);
      if (plural) {
        if (!value || typeof value !== "object") throw Error(path + ": expected plural forms");
        checkKeys(Object.keys(value), new Intl.PluralRules(locales[id].tag).resolvedOptions().pluralCategories, path);
      }
      for (const text of plural ? Object.values(value) : [value])
        if (parameters(text, path) !== expected) throw Error(path + ": placeholders differ from English");
    }
  }
  return keys.length;
}

export function readDomain(name) {
  const root = join("shared/i18n/messages", name);
  return Object.fromEntries(readdirSync(root).filter(file => file.endsWith(".json")).map(file => {
    const path = join(root, file);
    return [file.slice(0, -5), parseMessages(readFileSync(path, "utf8"), path)];
  }));
}

// Translation review is recorded per domain. A valid draft is not an approval.
export function checkReview(catalog, review, name) {
  const { status, unchanged } = review;
  checkKeys(Object.keys(status), ids, name + "/status");
  const exceptions = [];
  for (const id of ids) {
    const valid = id === "en" ? ["source"] : ["draft", "reviewed"];
    if (!valid.includes(status[id])) throw Error(name + "/" + id + ": invalid review status");
    if (id === "en") continue;
    for (const [key, text] of Object.entries(catalog[id])) {
      if (JSON.stringify(text) !== JSON.stringify(catalog.en[key])) continue;
      const item = id + "/" + key;
      if (typeof unchanged[item] !== "string" || !unchanged[item].trim())
        throw Error(name + "/" + item + ": explain unchanged English");
      exceptions.push(item);
    }
  }
  checkKeys(Object.keys(unchanged), exceptions, name + "/unchanged");
  return ids.filter(id => status[id] === "draft");
}

// Extract literal text only. Never execute popup, content-script or worker code in CI.
export const legacy = [
  ["src/app/stringsDictionary.ts", "entries"],
  ["extension/library/copy.js", "COPY"],
  ["extension/popup.js", "COPY"],
  ["extension/edgePanel.js", "COPY"],
];

export function legacyCatalog(file, name) {
  const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  let dictionary;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name)
      dictionary = properties(node.initializer, file);
    ts.forEachChild(node, visit);
  }
  visit(tree);
  const result = { en: {}, zh: {} };
  for (const [outer, group] of dictionary) {
    for (const [inner, value] of properties(group, file + "/" + outer)) {
      const [id, key] = name === "entries" ? [inner, outer] : [outer, inner];
      if (!ts.isStringLiteralLike(value)) throw Error(file + ": non-literal " + key);
      result[id][key] = value.text;
    }
  }
  return result;
}
