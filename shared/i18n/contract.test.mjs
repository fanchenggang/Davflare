import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import cases from "./cases.json" with { type: "json" };
import manifest from "./locales.json" with { type: "json" };
import { locales, ids, released, resolveLocale, requestLocale, sitePath, sponsorPath } from "./resolve.mjs";
import { formatDate, formatMoney, formatNumber, interpolate, translateMessage } from "./format.mjs";

test("contract version, type declarations, release gate and locale metadata", () => {
  assert.equal(manifest.version, 1);
  assert.deepEqual(ids, ["en", "zh", "zh-TW", "ja", "ko", "de", "ru"]);
  assert.deepEqual(released, ids);
  const types = readFileSync(new URL("./resolve.d.mts", import.meta.url), "utf8");
  for (const [type, values] of [["LocaleId", ids], ["ReleasedId", released]]) {
    assert.ok(types.includes("type " + type + " = " + values.map(id => JSON.stringify(id)).join(" | ") + ";"));
  }
  for (const field of ["name", "tag", "prefix", "chrome", "og"]) {
    const values = ids.map(id => locales[id][field]);
    assert.equal(new Set(values).size, ids.length);
    assert.ok(values.every(Boolean));
  }
  for (const id of ids) {
    const { tag, chrome, prefix } = locales[id];
    assert.equal(resolveLocale([tag], ids), id);
    assert.equal(resolveLocale([chrome], ids), id);
    assert.equal(sitePath(id, "/demo/?view=files"), prefix + "demo/?view=files");
    for (const center of [false, true]) {
      const url = new URL(sponsorPath(id, center), "https://davflare.com");
      assert.equal(url.pathname, center ? "/sponsor/center" : "/sponsor/");
      assert.equal(url.searchParams.get("lang"), id);
    }
  }
});

for (const row of cases) {
  const resolve = "header" in row ? requestLocale : resolveLocale;
  const value = "header" in row ? row.header : row.preferences;
  test("preference " + JSON.stringify(value), () => {
    assert.equal(resolve(value, ["en", "zh"]), row.legacy);
    assert.equal(resolve(value), row.all);
  });
}

test("formatting uses the requested locale and keeps the currency, time zone and placeholders", () => {
  const time = Date.UTC(2026, 11, 28, 23);
  const options = { dateStyle: "long", timeZone: "Asia/Shanghai" };
  for (const id of ids) {
    const tag = locales[id].tag;
    assert.equal(formatDate(id, time, options), new Date(time).toLocaleDateString(tag, options));
    for (const currency of ["CNY", "USD"])
      assert.equal(formatMoney(id, 32.5, currency), (32.5).toLocaleString(tag, { style: "currency", currency }));
  }
  assert.equal(formatNumber("de", 1234.5), "1.234,5");
  assert.equal(interpolate("{zero} {name} {missing} {constructor}", {zero: 0, name: "$&"}), "0 $& {missing} {constructor}");
  const en = { files: { one: "{count} file", other: "{count} files" } };
  assert.equal(translateMessage({en}, "ru", "files", {count: 21}), "21 files");
  assert.equal(translateMessage({en}, "ja", "unknown"), "unknown");
});
