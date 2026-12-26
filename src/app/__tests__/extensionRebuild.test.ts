import { createRequire } from "module";
import { vi } from "vitest";

const load = createRequire(import.meta.url);
const clips = load("../../../extension/clips.js");
const AI = load("../../../extension/intelligence.js");
const tools = load("../../../extension/libraryTools.js");
const bookmarks = load("../../../extension/bookmarks.js");
const tab = { title: "Example", url: "https://example.org/path?private=1" };
const image = {
  menuItemId: "davflare-clip-image",
  srcUrl: "https://images.example.org/p.jpg",
};
const item = {
  ...tab,
  note: "private",
  tags: ["web"],
  folder: "private",
  id: "1",
};
afterEach(() => vi.unstubAllGlobals());

test("clips retain the source, append once and never accept non-web resources", () => {
  expect(clips.draft(image, tab)).toMatchObject({
    source: tab.url,
    url: image.srcUrl,
    image: true,
  });
  expect(clips.draft({ selectionText: "  quote " }, tab)).toMatchObject({
    text: "quote",
    url: tab.url,
  });
  expect(clips.append("existing", "quote")).toBe("existing\n\nquote");
  expect(clips.append("existing\n\nquote", "quote")).toBe("existing\n\nquote");
  for (const srcUrl of [
    "file:///pwd",
    "javascript:alert(1)",
    "blob:https://example.org/x",
    "https://a:b@example.com/",
  ]) {
    expect(clips.draft({ ...image, srcUrl }, tab)).toBeNull();
  }
  expect(clips.draft({ selectionText: "  " }, tab)).toBeNull();
});

test("each clip window gets a distinct single-use session draft", async () => {
  const store = new Map();
  const create = vi.fn();
  vi.stubGlobal("chrome", {
    storage: {
      session: {
        set: (data: object) =>
          Object.entries(data).forEach(([k, v]) => store.set(k, v)),
        get: (key: string) => ({ [key]: store.get(key) }),
        remove: (key: string) => store.delete(key),
      },
    },
    windows: { create },
    runtime: { getURL: (s: string) => "chrome-extension://test/" + s },
  });
  for (const selectionText of ["first quote", "second quote"])
    await clips.open({ selectionText }, tab);
  const keys = create.mock.calls.map(([options]) =>
    new URL(options.url).searchParams.get("clip"),
  );
  expect(keys[0]).not.toBe(keys[1]);
  expect((await clips.consume(keys[1])).text).toBe("second quote");
  expect(await clips.consume(keys[1])).toBeNull();
  expect((await clips.consume(keys[0])).text).toBe("first quote");
  expect(store.size).toBe(0);
});

test("gallery and health filters use actual local metadata", () => {
  expect(tools.matches(item, { group: "covers" })).toBe(false);
  expect(
    tools.matches(
      { ...item, cover: "data:image/png;base64,AAAA" },
      { group: "covers" },
    ),
  ).toBe(true);
  expect(tools.matches(item, { group: "notes" })).toBe(true);
  expect(tools.matches({ ...item, note: " " }, { group: "notes" })).toBe(false);
  expect(tools.matches({ ...item, reading: "later" }, { group: "later" })).toBe(
    true,
  );
  expect(
    tools.matches(
      { ...item, added: 1 },
      { group: "stale", visits: { "1": { time: Date.now() } } },
    ),
  ).toBe(false);
});

test("clips round trip through the existing WebDAV pair", () => {
  const model = bookmarks.addBookmark(bookmarks.emptyModel(), {
    ...item,
    cover: "data:image/png;base64,AAAA",
    tags: ["图片剪藏"],
  }).model;
  const result = bookmarks.parseRemoteLibrary({
    html: bookmarks.serializeHtml(model),
    jsonText: bookmarks.modelToJsonText(model),
  });
  expect(result.bookmarks[0]).toMatchObject({
    cover: "data:image/png;base64,AAAA",
    note: item.note,
    tags: ["图片剪藏"],
  });
});

test("provider setup allows HTTPS and loopback and rejects credentials and cleartext remote hosts", () => {
  expect(AI.endpoint("http://127.0.0.1:11434/v1/")).toBe(
    "http://127.0.0.1:11434/v1",
  );
  expect(AI.endpoint("https://host.example/v1/")).toBe(
    "https://host.example/v1",
  );
  for (const base of [
    "http://host.example/v1",
    "https://a:b@host.example/v1",
    "file:///test",
    "https://host.example/?key=x",
  ])
    expect(() => AI.endpoint(base)).toThrow();
  expect(AI.documentText({ ...item, title: item.url })).toBe("web");
});
const args = () => ({
  base: "https://host.example/v1",
  model: "m",
  items: [item],
  signal: new AbortController().signal,
});
test("semantic results sort by cosine similarity, align unordered indices and limit the payload", async () => {
  const post = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          data: [
            { index: 2, embedding: [9, 0] },
            { index: 1, embedding: [0, 1] },
            { index: 0, embedding: [1, 0] },
          ],
        }),
      ),
  );
  vi.stubGlobal("fetch", post);
  const result = await AI.run({
    ...args(),
    items: [item, { ...item, title: "CSS" }],
    query: "style",
  });
  expect(result.map((r: { score: number }) => r.score)).toEqual([1, 0]);
  expect(post).toHaveBeenCalledWith(
    "https://host.example/v1/embeddings",
    expect.objectContaining({
      body: JSON.stringify({
        model: "m",
        input: ["style", "Example web", "CSS web"],
      }),
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    }),
  );
  expect(() => AI.vectors([{ index: 1, embedding: [1] }], 1)).toThrow();
  expect(() => AI.vectors([{ index: 0, embedding: [0] }], 1)).toThrow();
});

test("classification is preview only, validates folder names and respects cancellation", async () => {
  const data = { items: [{ index: 0, folder: "技术/前端" }] };
  const post = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(data) } }],
        }),
      ),
  );
  vi.stubGlobal("fetch", post);
  const result = await AI.run(args());
  expect(result[0].folder).toBe("技术/前端");
  expect(item.folder).toBe("private");
  expect(JSON.stringify(post.mock.calls)).not.toContain("private");
  expect(() =>
    AI.suggestions('{"items":[{"index":0,"folder":"../x"}]}', 1),
  ).toThrow();
  expect(() => AI.suggestions('{"items":[]}', 1)).toThrow();
  const ctrl = new AbortController();
  ctrl.abort();
  await expect(AI.run({ ...args(), signal: ctrl.signal })).rejects.toThrow();
  expect(post).toHaveBeenCalledTimes(1);
});
