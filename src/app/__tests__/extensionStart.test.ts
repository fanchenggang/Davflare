import { vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
const route = readFileSync(
  resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../extension/startRoute.js",
  ),
  "utf8",
);
import html from "../../../extension/bookmarks.html?raw";
import { createRequire } from "node:module";
const { matches } = createRequire(import.meta.url)(
  "../../../extension/libraryTools.js",
);

function run(search = "", mode = "", override = true) {
  const replace = vi.fn(),
    setItem = vi.fn();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const getManifest = () =>
    override ? { chrome_url_overrides: { newtab: "bookmarks.html" } } : {};
  new Function(
    "globalThis",
    "document",
    "location",
    "localStorage",
    "navigator",
    route,
  )(
    { chrome: { runtime: { getManifest } } },
    doc,
    { search, replace },
    { getItem: () => mode, setItem },
    { language: "zh-CN" },
  );
  doc.dispatchEvent(new Event("DOMContentLoaded"));
  return { replace, setItem, doc };
}
test("new tabs default to the full library and allow opting into quick access", () => {
  const { doc, replace, setItem } = run();
  expect(replace).not.toHaveBeenCalled();
  expect(run("", "full").replace).not.toHaveBeenCalled();
  const field = doc.getElementById("startMode") as unknown as HTMLSelectElement;
  expect(field.value).toBe("full");
  field.value = "light";
  field.dispatchEvent(new Event("change"));
  expect(setItem).toHaveBeenCalledWith("davflare.newTabLayout", "light");
});
test("quick access only redirects bare new tabs and can be turned off", () => {
  expect(run("", "light").replace).toHaveBeenCalledWith("start.html");
  expect(run("", "light", false).replace).not.toHaveBeenCalled();
  for (const search of ["?view=bookmarks", "?view=drive", "?q=test"])
    expect(run(search, "light").replace).not.toHaveBeenCalled();
  const { doc, setItem } = run("?view=settings", "light");
  const field = doc.getElementById("startMode") as unknown as HTMLSelectElement;
  expect(field.value).toBe("light");
  field.value = "full";
  field.dispatchEvent(new Event("change"));
  expect(setItem).toHaveBeenCalledWith("davflare.newTabLayout", "full");
});
test("search respects host boundaries, tags, and recent visit eligibility", () => {
  const item = {
    id: "a",
    title: "Guide",
    url: "https://docs.example.org/",
    tags: ["Web"],
    note: "",
    folder: "",
  };
  expect(matches(item, { query: "site:example.org guide web" })).toBe(true);
  expect(matches(item, { query: "site:ample.org" })).toBe(false);
  expect(matches(item, { group: "visited", visits: {} })).toBe(false);
  expect(matches(item, { group: "visited", visits: { a: { count: 1 } } })).toBe(
    true,
  );
});
