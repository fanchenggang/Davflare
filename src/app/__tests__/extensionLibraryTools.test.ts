import { createRequire } from "node:module";
const load = createRequire(import.meta.url);
const tools = load("../../../extension/libraryTools.js");
const codec = load("../../../extension/bookmarks.js");
const rows = [
  {id:"a", url:"https://blog.example.org/", tags:["Docs"], title:"Alpha", reading:"later", pinned:true, note:"keep"},
  {id:"b", url:"https://blog.example.org/", tags:["More"], note:"second"},
];
const model = codec.normalizeModel({bookmarks: rows});
const first = model.bookmarks[0];

test("compiled filters keep tag, group, domain and fuzzy search semantics", () => {
  expect(tools.split("Docs, Docs， More")).toEqual(["Docs","More"]);
  expect(tools.createMatcher({query:"site:example.org ALpha docs",group:"later",tags:["Docs"],pinned:true})(first)).toBe(true);
  for (const group of ["untagged","read","archive","visited","covers","untitled"])
    expect(tools.createMatcher({group})(first)).toBe(false);
  const matchesQuery = vi.fn().mockReturnValue(true);
  const match = tools.createMatcher({ query:"zimu" }, {}, {matchesQuery});
  expect([first,first].filter(match)).toHaveLength(2);
  expect(matchesQuery).toHaveBeenCalledTimes(1);
  expect(tools.scope({instanceUrl:"one",username:"a"})).not.toBe(tools.scope({instanceUrl:"one",username:"b"}));
});
test("duplicate merge and optimistic single edits preserve identity", () => {
  const next = tools.merge(model,["a","b"],"a",codec);
  expect(next.bookmarks[0].tags).toEqual(["Docs","More"]);
  expect(next.bookmarks[1].deleted).toBe(true);
  expect(() => tools.merge(model,["a"],"a",codec)).toThrow();
  expect(tools.change(next,first,{note:"stale"},codec)).toBeNull();
  expect(tools.change(model,first,{note:"new"},codec).bookmarks[0].note).toBe("new");
  expect(tools.change(model,first,{},codec,true).bookmarks[0].deleted).toBe(true);
  expect(tools.suggest(first,[{match:"ample.org"},{match:"#alpha"}])).toEqual({match:"#alpha"});
  expect(tools.suggest(first,[{match:"example.org"}])).toBeTruthy();
  expect(tools.suggest({url:"invalid"},[])).toBeNull();
});
test("local key enumeration handles both Chrome storage contracts", async () => {
  const local = {get:async () => ({a:1})};
  vi.stubGlobal("chrome",{storage:{local}});
  try {
    expect(await tools.localKeys()).toEqual(["a"]);
    Object.assign(local,{getKeys:async () => ["b"]});
    expect(await tools.localKeys()).toEqual(["b"]);
  } finally { vi.unstubAllGlobals(); }
});

test("virtual rows window the list and move focus to End and Home", () => {
  const createRows = load("../../../extension/virtualRows.js");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const rows = createRows({
    $: () => host, finish: vi.fn(), canScroll: () => true,
    rowNode: (item: number) => {
      const row = document.createElement("div");
      row.className = "row";
      const link = document.createElement("a");
      link.href = "#"+item;
      link.scrollIntoView = vi.fn();
      row.appendChild(link);
      return row;
    },
  });
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => cb());
  try {
    rows.render(Array.from({length:10000}, (_,i) => i));
    expect(host.childElementCount).toBeLessThan(100);
    rows.move(host.firstElementChild,1,false,true);
    expect(document.activeElement?.getAttribute("href")).toBe("#9999");
    rows.move(host.lastElementChild,-1,true,false);
    expect(document.activeElement?.getAttribute("href")).toBe("#0");
    window.dispatchEvent(new Event("resize"));
    expect(host.firstElementChild?.getAttribute("aria-setsize")).toBe("10000");
    rows.render(null);
    expect(host.hasAttribute("role")).toBe(false);
  } finally {
    rows.dispose();
    host.remove();
    vi.unstubAllGlobals();
  }
});

test("popup clipping keeps text out of the URL and clears a failed or consumed session", async () => {
  const clips = load("../../../extension/clips.js");
  const saved: Record<string, unknown> = {};
  const session = {
    set: (data: object) => Object.assign(saved,data),
    get: () => saved,
    remove: (key: string) => delete saved[key],
  };
  const create = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("closed"));
  vi.stubGlobal("chrome",{storage:{session},windows:{create},runtime:{getURL:(x:string)=>x}});
  try {
    const tab = {url:"https://example.org"};
    await clips.open({selectionText:"personal note"},tab);
    const url = create.mock.calls[0][0].url;
    expect(url).not.toContain("personal");
    expect((await clips.consume(url.split("=")[1])).text).toBe("personal note");
    expect(await clips.consume(url.split("=")[1])).toBeNull();
    await expect(clips.open({selectionText:"private"},tab)).rejects.toThrow("closed");
    expect(saved).toEqual({});
  } finally { vi.unstubAllGlobals(); }
});
