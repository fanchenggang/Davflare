import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { checkCatalog, checkReview, parseMessages, readDomain, legacy, legacyCatalog } from "./catalog.mjs";
import review from "../../shared/i18n/review.json" with { type: "json" };
import { translateMessage } from "../../shared/i18n/format.mjs";
import { ids } from "../../shared/i18n/resolve.mjs";
import cases from "../../shared/i18n/cases.json" with { type: "json" };

const common = readDomain("common");
test("setup and publishing translations retain operating instructions", () => {
  const workspace = readDomain("workspace");
  for (const id of ids) {
    const text = workspace[id];
    for (const [key, terms] of Object.entries({
      mcpExportCursorHint: ["~/.cursor/mcp.json", ".cursor/mcp.json"],
      setupNotReady: ["mcp.json"],
      publishDownloadsTooLarge: ["SHA-256", "{size}", "{max}"],
      flagApiKeyHint: ["401", "404", "MCP"],
      imageHostExportTyporaHint: ["YOUR_API_KEY", "$1"],
      mobileUploadHint: ["/api/upload", "/api/images"],
    })) {
      let rest = text[key];
      for (const term of terms) {
        assert.ok(rest.includes(term), id + "/" + key + " must retain " + term);
        rest = rest.replace(term, "");
      }
    }
  }
});

test("all drive keys have a single matching bilingual source", () => {
  const drive = legacyCatalog(...legacy[0]);
  const workspace = readDomain("workspace"), publishing = readDomain("publishing");
  for (const id of ["en", "zh"]) {
    assert.deepEqual({ ...workspace[id], ...publishing[id] }, drive[id]);
    assert.ok(Object.keys(workspace[id]).every(key => !Object.hasOwn(publishing[id], key)));
  }
});
test("Web and popup resources agree with the shared locale contract", () => {
  const drive = legacyCatalog(...legacy[0]);
  const world = { navigator: { language: "en", languages: ["en"] } };
  runInNewContext(readFileSync("extension/i18n.js", "utf8"), world);
  for (const { preferences, legacy, all } of cases) {
    if (!preferences) continue;
    assert.equal(world.DavflareI18n.resolveLocale(preferences, ["en", "zh"]), legacy);
    assert.equal(world.DavflareI18n.resolveLocale(preferences), all);
  }
  for (const id of ["en", "zh"]) {
    for (const key of ["save", "cancel", "upload"])
      assert.equal(translateMessage(common, id, key), drive[id][key]);
  }
});

test("all seven locales resolve real messages and Russian count forms", () => {
  for (const id of ids) {
    assert.equal(translateMessage(common, id, "upload"), common[id].upload);
    assert.ok(!translateMessage(common, id, "fileCount", { count: 2 }).includes("{"));
  }
  for (const [count, word] of [[0,"файлов"],[1,"файл"],[2,"файла"],[5,"файлов"],
    [11,"файлов"],[21,"файл"],[22,"файла"],[25,"файлов"],[1.5,"файла"]]) {
    assert.equal(translateMessage(common, "ru", "fileCount", {count}),
      count.toLocaleString("ru") + " " + word);
  }
});

test("invalid catalogs cannot pass the release check", () => {
  for (const [mutate, failure] of [
    [c => delete c.ko, /missing \[ko\]/],
    [c => delete c.ja.save, /ja: missing \[save\]/],
    [c => c.de.extra = "!", /extra \[extra\]/],
    [c => c.zh.upload = " ", /empty/],
    [c => delete c.ru.fileCount.few, /missing \[few\]/],
    [c => c.en.fileCount.one = "a file", /placeholders/],
    [c => c["zh-TW"].fileCount.other = "{n} 個檔案", /placeholders/],
  ]) {
    const catalog = structuredClone(common);
    mutate(catalog);
    assert.throws(() => checkCatalog(catalog, "common"), failure);
  }
  assert.throws(() => parseMessages('{"a":"1","a":"2"}', "test.json"), /duplicate a/);
  assert.throws(() => parseMessages('{"a":{"one":"a","one":"b"}}', "test.json"), /duplicate one/);
});

test("unexplained English copies and invalid review states fail validation", () => {
  const copy = structuredClone(common);
  const record = structuredClone(review.common);
  copy.ja.upload = copy.en.upload;
  assert.throws(() => checkReview(copy, record, "common"), /explain unchanged English/);
  record.unchanged["ja/upload"] = "Test exception";
  assert.doesNotThrow(() => checkReview(copy, record, "common"));
  record.status.ja = "unknown";
  assert.throws(() => checkReview(copy, record, "common"), /invalid review status/);
});
