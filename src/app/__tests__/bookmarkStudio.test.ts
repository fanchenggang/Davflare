import { createRequire } from "node:module";
import { parseNavPayload, renderNavPage } from "../../../functions/sitePages";
const load = createRequire(import.meta.url);
const B = load("../../../extension/bookmarks.js");
const V = load("../../../extension/bookmarksView.js");
const T = load("../../../extension/libraryTools.js");
const D = load("../../../extension/dav.js");
const sample = () =>
  B.normalizeModel({
    bookmarks: [
      {
        id: "a",
        title: "布局",
        url: "https://docs.example.com/css",
        folder: "Docs",
        tags: ["design", "CSS"],
        note: "Grid",
        pinned: true,
        reading: "later",
        cover: "data:image/jpeg;base64,AAAA",
        added: 10000,
      },
      {
        id: "b",
        title: "Other",
        url: "https://docs.example.com/css?utm_source=copy",
        tags: ["CSS", "web"],
        note: "Flex",
        added: 11000,
      },
      {
        id: "c",
        title: "Other",
        url: "https://notexample.com/",
        tags: [],
        added: 12000,
      },
    ],
  });
test("ANDs folder, tags, pin, domain, words and reading filter without matching sibling domains", () => {
  const opts = {
    tags: ["design", "CSS"],
    pinned: true,
    group: "later",
    query: "site:example.com CSS Grid",
  };
  const rows = V.filterBookmarks(sample(), { folder: "Docs" });
  expect(T.matches(rows[0], opts, null, V)).toBe(true);
  expect(T.matches(rows[0], { ...opts, tags: ["other"] }, null, V)).toBe(false);
  expect(
    T.matches(sample().bookmarks[2], { query: "site:example.com" }, null, V),
  ).toBe(false);
  expect(
    T.matches(
      rows[0],
      { group: "visited", visits: { a: { count: 1 } } },
      null,
      V,
    ),
  ).toBe(true);
  expect(T.matches(rows[0], { group: "frequent" }, null, V)).toBe(false);
});
test("edits by id, blocks stale revisions, preserves metadata and soft deletes", () => {
  const m = sample(),
    [a, b] = m.bookmarks;
  const next = T.change(m, b, { note: "edited", tags: ["New"] }, B);
  expect(next.bookmarks[0]).toEqual(a);
  expect(next.bookmarks[1].note).toBe("edited");
  expect(T.change(next, b, { title: "stale" }, B)).toBeNull();
  expect(T.change(next, a, {}, B, true).bookmarks[0].deleted).toBe(true);
  const remote = B.parseRemoteLibrary({
    html: B.serializeHtml(next),
    jsonText: B.modelToJsonText(next),
  });
  expect(
    remote.bookmarks.find((x: { id: string }) => x.id === "a"),
  ).toMatchObject({ reading: "later", cover: a.cover, pinned: true });
  expect(
    B.updateBookmark(m, "a", { cover: "https://external", reading: "bad" })
      .bookmarks[0].cover,
  ).toBeUndefined();
});
test("merges distinct annotations into selected copy and retains recoverable originals", () => {
  const m = sample(),
    result = T.merge(m, ["a", "b"], "b", B);
  expect(result.bookmarks[1]).toMatchObject({
    note: "Flex\n\nGrid",
    tags: ["CSS", "web", "design"],
  });
  expect(result.bookmarks[0].deleted).toBe(true);
  expect(m.bookmarks[0].deleted).toBe(false);
  expect(() => T.merge(m, ["a", "c"], "a", B)).toThrow();
});
test("suggestions and cached settings are scoped", () => {
  const rules = [
    { match: "example.com", folder: "Docs" },
    { match: "#layout", folder: "Notes" },
  ];
  expect(T.suggest(sample().bookmarks[0], rules)).toEqual(rules[0]);
  expect(T.suggest(sample().bookmarks[2], rules)).toBeUndefined();
  expect(
    T.suggest({ title: "Layout", url: "https://other.com/" }, rules),
  ).toEqual(rules[1]);
  expect(T.split(" a, b，a ")).toEqual(["a", "b"]);
  expect(T.scope({ username: "a" })).not.toBe(T.scope({ username: "b" }));
  expect(T.scope({ basePath: "x" })).not.toBe(T.scope({ basePath: "y" }));
});
test("same HTML gets a fresh revision on metadata changes and initial creation cannot replace an existing library", async () => {
  const writes: RequestInit[] = [];
  const client = D.createDavClient({
    instanceUrl: "https://example.org",
    fetchImpl: async (url: string, init: RequestInit) => {
      if (url.endsWith(".html")) writes.push(init);
      return new Response(null, { status: 201, headers: { etag: '"1"' } });
    },
  });
  const html = B.serializeHtml(sample());
  const first = await client.putBookmarks({ html, json: "{}" });
  expect(first.pair).toMatchObject({ html: '"1"', metadata: '"1"' });
  const second = await client.putBookmarks({ html, json: "{}", etag: first.etag, pair: first.pair });
  expect(second.jsonSaved).toBe(true);
  expect(writes[0].headers).toMatchObject({ "If-None-Match": "*" });
  expect(writes[1].headers).toMatchObject({ "If-Match": '"1"' });
  expect(writes[0].body).not.toEqual(writes[1].body);
  expect(B.parseHtml(String(writes[0].body)).bookmarks).toHaveLength(3);
});
test("navigation layouts accept only known options and escape initials", () => {
  const groups = [
    {
      name: "Group",
      links: [{ title: "<test>", href: "https://example.org/" }],
    },
  ];
  for (const layout of ["tiles", "compact", "injected"]) {
    const parsed = parseNavPayload({ groups, layout });
    if (!parsed.ok) throw Error(parsed.error);
    const html = renderNavPage(parsed);
    expect(html).not.toContain("<test>");
    expect(html).not.toContain("injected");
    if (layout !== "injected")
      expect(html).toContain('class="card nav-' + layout + '"');
  }
});

test("a discarded duplicate never shadows the retained entry", () => {
  const result = T.merge(sample(), ["a", "b"], "b", B);
  expect(B.trashedByUrl(result, result.bookmarks[0].url)).toBeNull();
  expect(B.addBookmark(result, { url: result.bookmarks[0].url }).added).toBe(
    false,
  );
  const before = { ...result.bookmarks[1], added: 123 };
  expect(
    T.change(result, before, { title: "same entry" }, B).bookmarks[1].title,
  ).toBe("same entry");
});

test("do not rebuild a library from HTML after metadata read failure", async () => {
  for (const status of [200, 500]) {
    const client = D.createDavClient({
      instanceUrl: "https://example.org",
      fetchImpl: async (url: string) =>
        new Response("invalid", {
          status: url.endsWith(".json") ? status : 200,
        }),
    });
    expect((await client.getBookmarks()).ok).toBe(false);
  }
});
