import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { vi } from "vitest";
import BookmarkLibrary, { driveLibraryHost } from "../../BookmarkLibrary";
import { authFetch, setCredentials, clearCredentials } from "../auth";
import { setLang } from "../strings";
import {
  setBookmarkVisibility,
  useBookmarkVisibility,
} from "../bookmarkPreference";

vi.mock("../auth", async () => ({
  ...(await vi.importActual("../auth")),
  authFetch: vi.fn(),
}));
const api = vi.mocked(authFetch);
const props = {
  user: "demo",
  close: vi.fn(),
  themeMode: "dark" as const,
  onThemeModeChange: vi.fn(),
};
beforeEach(() => {
  setLang("en");
  localStorage.clear();
  sessionStorage.clear();
  setCredentials({ username: "demo", password: "private-test-value" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ active: false })),
  );
  vi.clearAllMocks();
  api.mockReset();
});
afterEach(() => {
  cleanup();
  clearCredentials();
  vi.unstubAllGlobals();
});

const guide = {
  id: "b",
  title: "Guide",
  url: "https://example.org/",
  tags: ["docs"],
  reading: "later",
  note: "Note",
};
function server(entries: object[] = [guide]) {
  const db = {
    snapshot: "",
    json: JSON.stringify({ version: 1, bookmarks: entries }),
    html: "",
    htmlFailure: 0,
    jsonFailure: 0,
    htmlTag: '"1"',
    jsonTag: '"1"',
    writes: [] as string[],
  };
  api.mockImplementation(async (url, init) => {
    const key = String(url).split("/").pop();
    if (init?.method === "MKCOL") return new Response(null, { status: 405 });
    if (key === "snapshots.json" && db.snapshot)
      return Response.json(
        {
          snapshots: [
            {
              id: "saved",
              bookmarkId: "b",
              url: guide.url,
              title: "Offline copy",
            },
          ],
        },
        { headers: { etag: '"s"' } },
      );
    if (key === "saved.html") return new Response(db.snapshot);
    if (key !== "bookmarks.html" && key !== "bookmarks.json")
      return new Response(null, { status: 404 });
    const json = key.endsWith(".json");
    if (init?.method === "PUT") {
      db.writes.push(key);
      const failure = json ? db.jsonFailure : db.htmlFailure;
      if (failure) return new Response(null, { status: failure });
      if (json) {
        db.json = String(init.body);
        db.jsonTag = '"j"';
      } else {
        db.html = String(init.body);
        db.htmlTag = '"h"';
      }
    }
    return new Response(json ? db.json : db.html, {
      headers: { etag: json ? db.jsonTag : db.htmlTag },
    });
  });
  return db;
}

// jsdom doesn't load srcdoc. Execute the actual ordered classic scripts in
// the frame's own realm. No chrome APIs or substitute UI are installed.
function mount() {
  const view = render(<BookmarkLibrary {...props} />);
  const frame = screen.getByTitle("Bookmarks") as HTMLIFrameElement;
  function boot() {
    const w = frame.contentWindow as Window & typeof globalThis;
    const doc = w.document;
    doc.documentElement.innerHTML = frame.srcdoc;
    Object.assign(w, {
      matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
      TextEncoder,
      TextDecoder,
      confirm: vi.fn(() => true),
    });
    w.HTMLElement.prototype.scrollIntoView = vi.fn();
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new w.Event("close"));
    };
    const scripts = Array.from(doc.scripts, (script) => {
      const path = script.getAttribute("src")!;
      if (!path.startsWith("/extension/")) throw Error(path.slice(0, 100));
      return readFileSync(path.slice(1).split("?")[0], "utf8");
    });
    w.eval(scripts.join("\n;\n"));
    const $ = (selector: string) => {
      const el = doc.querySelector<HTMLElement>(selector);
      if (!el) throw Error("Missing " + selector);
      return el;
    };
    const click = (selector: string) => $(selector).click();
    const fill = (selector: string, value: string) => {
      ($(selector) as HTMLInputElement).value = value;
      $(selector).dispatchEvent(new w.Event("input", { bubbles: true }));
    };
    const submit = (selector: string) =>
      $(selector).dispatchEvent(
        new w.Event("submit", { bubbles: true, cancelable: true }),
      );
    const count = (n: number) =>
      waitFor(() => expect($("#navAllCount").textContent).toBe(String(n)));
    return {
      frame,
      doc,
      w,
      $,
      click,
      fill,
      submit,
      count,
      unmount: view.unmount,
    };
  }
  return boot();
}

test("switching the host language preserves the open editor without a sync or frame reload", async () => {
  const db = server();
  const { frame, doc, $, click, fill, count } = mount();
  await count(1);
  click("#cards .edit");
  fill("#noteInput", "未保存 · 아직 저장하지 않음");
  const editor = $("#noteInput") as HTMLTextAreaElement;
  for (const id of ["ko", "de", "en"] as const) {
    await act(async () => { await setLang(id); });
    await waitFor(() => expect(doc.documentElement.lang).toBe(id));
    expect(frame.contentDocument).toBe(doc);
    expect($("#noteInput")).toBe(editor);
    expect(editor.value).toBe("未保存 · 아직 저장하지 않음");
    expect(db.writes).toHaveLength(0);
  }
});

test("drive runs the extension library with account-scoped data and no Chrome privileges", async () => {
  const db = server();
  const { frame, doc, $, click, fill, submit, count } = mount();
  expect(frame.srcdoc).not.toMatch(
    /private-test-value|drive\/drive.js|credentials.js|startRoute.js/,
  );
  await count(1);
  expect($("#cards h3").textContent).toBe("Guide");
  expect(doc.documentElement.dataset.theme).toBe("dark");
  for (const id of [
    "switchTabRules",
    "switchWorkspaces",
    "importBrowserBtn",
    "snapCapture",
    "groupLinks",
  ])
    expect($("#" + id).hidden).toBe(true);
  click("#cards .edit");
  fill("#noteInput", "Revised");
  fill("#detailFolder", "Work/Docs");
  submit("#tagForm");
  await waitFor(() =>
    expect(JSON.parse(db.json).bookmarks[0]).toMatchObject({
      note: "Revised",
      folder: "Work/Docs",
      tags: ["docs"],
    }),
  );
  click("#createBtn");
  fill("#addUrl", "https://example.net/");
  fill("#addTitleInput", "Second");
  submit("#addForm");
  await count(2);
  fill("#search", "site:example.org");
  await waitFor(() =>
    expect(doc.querySelectorAll("#cards h3")).toHaveLength(1),
  );
  click("#filterReset");
  click("#cards .del");
  click("#confirmOk");
  await waitFor(() => expect(db.writes).toHaveLength(6));
  click("#navTrash");
  click("#viewTrash .edit");
  await waitFor(() => expect(db.writes).toHaveLength(8));
  await count(2);
  click("#switchDrive");
  expect(props.close).toHaveBeenCalledOnce();
});
test("Web bookmark visibility can be toggled locally", () => {
  function Visibility() {
    const show = useBookmarkVisibility();
    return (
      <button onClick={() => setBookmarkVisibility(!show)}>
        {String(show)}
      </button>
    );
  }
  render(<Visibility />);
  fireEvent.click(screen.getByText("true"));
  fireEvent.click(screen.getByText("false"));
  expect(screen.getByText("true")).toBeTruthy();
});

test("bridge checks the active account and destination, scopes preferences and preserves nested paths", async () => {
  const path = vi.fn();
  const bridge = driveLibraryHost(props, "work/项目", "zh", path);
  const request = bridge.config.fetchImpl;
  expect(bridge.config.basePath).toBe("work/%E9%A1%B9%E7%9B%AE");
  for (const url of [
    "https://other.test/webdav/",
    "http://localhost/api/keys",
    "http://localhost/webdav/../api/keys",
  ])
    await expect(request(url, {})).rejects.toThrow();
  await request("http://localhost/api/sites", { method: "POST" });
  expect(api).toHaveBeenCalledWith("http://localhost/api/sites", {
    method: "POST",
    redirect: "error",
  });
  await bridge.preferences.set({ bookmarkFavorites: ["docs"] });
  expect(await bridge.preferences.get(["bookmarkFavorites"])).toEqual({
    bookmarkFavorites: ["docs"],
  });
  expect(
    await driveLibraryHost(props, "other", "zh", path).preferences.get([
      "bookmarkFavorites",
    ]),
  ).toEqual({ bookmarkFavorites: null });
  bridge.changePath("docs/projects");
  expect(path).toHaveBeenCalledWith("docs/projects");
  expect(localStorage.getItem("davflare.library.path.demo")).toBe(
    "docs/projects",
  );
  setCredentials({ username: "someone", password: "" });
  await expect(request("http://localhost/webdav/docs/", {})).rejects.toThrow();
  setCredentials({ username: "demo", password: "" });
  bridge.disconnect();
  await expect(request("http://localhost/webdav/docs/", {})).rejects.toThrow();
  expect(api).toHaveBeenCalledTimes(1);
});

test("nested paths, theme, accessible dialogs, preference tools and return to drive", async () => {
  server();
  localStorage.setItem("davflare.library.path.demo", "work/项目");
  localStorage.setItem("davflare.library.compact", "1");
  const { w, doc, $, click, fill, submit, count } = mount();
  await count(1);
  expect(
    api.mock.calls.some(([url]) =>
      String(url).includes("/webdav/work/%E9%A1%B9%E7%9B%AE/bookmarks.html"),
    ),
  ).toBe(true);
  expect($("#viewList").getAttribute("aria-pressed")).toBe("true");
  click("#themeToggle");
  expect(props.onThemeModeChange).toHaveBeenCalledWith("system");
  for (const id of [
    "toolsBtn",
    "navHealth",
    "intelligence",
    "importBtn",
    "exportBtn",
  ]) {
    click("#" + id);
    expect(doc.querySelector("dialog[open]")).toBeTruthy();
    doc.querySelector<HTMLDialogElement>("dialog[open]")!.close();
  }
  click("#switchSettings");
  fill("#bookmarkPath", "a/../b");
  submit("#settingsForm");
  expect($("#settingsStatus").textContent).toMatch(/Invalid path/);
  expect($("#davUser").closest("fieldset")?.hidden).toBe(true);
  await waitFor(() =>
    expect($("#storageStatus").textContent).not.toMatch(
      /Calculating|Measuring|Loading/i,
    ),
  );
  click("#switchBookmarks");
  click("#createBtn");
  const escape = () =>
    doc.body.dispatchEvent(
      new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  escape();
  expect(props.close).not.toHaveBeenCalled();
  click("#addCancel");
  escape();
  expect(props.close).toHaveBeenCalledOnce();
});

test("repeated saves merge tags and notes, anchors remain distinct, oversized tags are rejected", async () => {
  const db = server();
  const { click, fill, submit, count, $ } = mount();
  await count(1);
  click("#createBtn");
  fill("#addUrl", guide.url);
  fill("#addTags", "a".repeat(65));
  submit("#addForm");
  expect($("#addError").textContent).toMatch(/32 tags/);
  fill("#addTags", "next，docs");
  fill("#addNote", "New");
  submit("#addForm");
  await waitFor(() =>
    expect(JSON.parse(db.json).bookmarks[0]).toMatchObject({
      tags: ["docs", "next"],
      note: "Note\n\nNew",
    }),
  );
  click("#createBtn");
  fill("#addUrl", guide.url + "#two");
  fill("#addReading", "later");
  submit("#addForm");
  await count(2);
  expect(JSON.parse(db.json).bookmarks[1].reading).toBe("later");
  click("#cards .edit");
  fill("#tagInput", "a".repeat(65));
  submit("#tagForm");
  expect($("#tagError").textContent).toMatch(/32 tags/);
  await waitFor(() => expect($("#snapInfo").textContent).toBeTruthy());
  expect(db.writes).toHaveLength(4);
});

test.each([false, true])(
  "duplicate cleanup keeps the oldest item and never truncates tags (overflow %s)",
  async (overflow) => {
    const db = server([
      {
        ...guide,
        added: 1,
        tags: overflow
          ? Array.from({ length: 32 }, (_, i) => String(i))
          : guide.tags,
      },
      { ...guide, id: "c", added: 2, tags: ["other"] },
    ]);
    const { click, count, $ } = mount();
    await count(2);
    click("#navDuplicates");
    click("#dupKeepOldestAll");
    if (overflow) {
      expect($("#banner").textContent).toMatch(/32 tags/);
      expect(db.writes).toHaveLength(0);
    } else {
      await waitFor(() =>
        expect(JSON.parse(db.json).bookmarks[0].tags).toEqual([
          "docs",
          "other",
        ]),
      );
      await count(1);
      click("#undoBtn");
      await count(2);
    }
  },
);

test("damaged metadata blocks new writes until a successful refresh", async () => {
  const db = server();
  db.json = "{";
  const { click, $, count } = mount();
  await waitFor(() =>
    expect($("#banner").textContent).toMatch(/JSON|metadata|bookmarks.json/i),
  );
  expect(($("#createBtn") as HTMLButtonElement).disabled).toBe(true);
  db.json = JSON.stringify({ bookmarks: [guide] });
  click("#libRefresh");
  await count(1);
  expect(($("#createBtn") as HTMLButtonElement).disabled).toBe(false);
});

test("failed HTML write retains the editor and partial metadata retry writes only JSON", async () => {
  const db = server();
  db.htmlFailure = 500;
  const { click, $, fill, submit, count } = mount();
  await count(1);
  click("#cards .edit");
  fill("#noteInput", "Draft");
  submit("#tagForm");
  await waitFor(() => expect($("#tagError").textContent).toBeTruthy());
  expect(($("#noteInput") as HTMLTextAreaElement).value).toBe("Draft");
  db.htmlFailure = 0;
  db.jsonFailure = 503;
  submit("#tagForm");
  await waitFor(() => expect($("#banner button")).toBeTruthy());
  expect(sessionStorage.length).toBe(1);
  db.jsonFailure = 0;
  click("#banner button");
  await waitFor(() => expect(sessionStorage.length).toBe(0));
  expect(JSON.parse(db.json).bookmarks[0].note).toBe("Draft");
  expect(db.writes).toEqual([
    "bookmarks.html",
    "bookmarks.html",
    "bookmarks.json",
    "bookmarks.json",
  ]);
});

test("412 retains draft, shows latest fields and requires explicit merge and save using fresh validators", async () => {
  const db = server();
  const { click, $, fill, submit, count } = mount();
  await count(1);
  click("#cards .edit");
  fill("#noteInput", "Local");
  fill("#tagInput", "mine");
  db.json = JSON.stringify({
    bookmarks: [{ ...guide, title: "Latest", note: "Remote", tags: ["other"] }],
  });
  db.htmlTag = '"2"';
  db.htmlFailure = 412;
  submit("#tagForm");
  await waitFor(() => expect($("#mergeChanges").hidden).toBe(false));
  expect($("#tagError").textContent).toContain("Latest");
  click("#mergeChanges");
  expect(($("#noteInput") as HTMLTextAreaElement).value).toBe(
    "Remote\n\nLocal",
  );
  expect(db.writes).toHaveLength(1);
  db.htmlFailure = 0;
  submit("#tagForm");
  await waitFor(() =>
    expect(JSON.parse(db.json).bookmarks[0].tags).toEqual(["other", "mine"]),
  );
  const put = api.mock.calls.filter(
    ([url, init]) => String(url).endsWith(".html") && init?.method === "PUT",
  );
  expect(new Headers(put[1][1]?.headers).get("If-Match")).toBe('"2"');
});

test("reopen a pending copy, then require confirmation before discarding it for newer remote data", async () => {
  const db = server();
  db.jsonFailure = 503;
  const first = mount();
  await first.count(1);
  first.click("#cards .edit");
  first.fill("#tagTitleInput", "Local");
  first.submit("#tagForm");
  await waitFor(() => expect(sessionStorage.length).toBe(1));
  first.unmount();
  db.html = "";
  db.htmlTag = '"3"';
  db.jsonFailure = 0;
  const { click, $, w, count } = mount();
  await count(1);
  expect($("#cards h3").textContent).toBe("Local");
  expect(($("#createBtn") as HTMLButtonElement).disabled).toBe(true);
  click("#banner button");
  await waitFor(() => expect($("#banner button:nth-of-type(3)")).toBeTruthy());
  vi.mocked(w.confirm).mockReturnValueOnce(false);
  click("#banner button:last-child");
  expect(sessionStorage.length).toBe(1);
  click("#banner button:last-child");
  await waitFor(() => expect($("#cards h3").textContent).toBe("Guide"));
  expect(sessionStorage.length).toBe(0);
});

test("storage failure warns before leaving the only pending copy", async () => {
  const db = server();
  db.jsonFailure = 503;
  const { click, w, fill, submit, count, $ } = mount();
  await count(1);
  const fail = vi
    .spyOn(w.Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw Error("quota");
    });
  try {
    click("#cards .edit");
    fill("#noteInput", "Unsynced");
    submit("#tagForm");
    await waitFor(() => expect($("#banner button")).toBeTruthy());
    vi.mocked(w.confirm).mockReturnValueOnce(false);
    click("#switchDrive");
    expect(props.close).not.toHaveBeenCalled();
    click("#switchDrive");
    expect(props.close).toHaveBeenCalledOnce();
  } finally {
    fail.mockRestore();
  }
});

test("10,000 bookmarks bound the rendered cards and virtual rows, filter the final entry and reset", async () => {
  server(
    Array.from({ length: 10000 }, (_, i) => ({
      ...guide,
      id: String(i),
      title: "Card #" + i,
      url: "https://example.org/" + i,
    })),
  );
  const { click, fill, count, doc, $ } = mount();
  await count(10000);
  expect(doc.querySelectorAll("#cards .card").length).toBeLessThanOrEqual(120);
  click("#viewList");
  expect(doc.querySelectorAll("#rows .row").length).toBeLessThan(100);
  fill("#search", "Card #9999");
  await waitFor(() => expect($("#rows").textContent).toContain("Card #9999"));
  click("#filterReset");
  expect($("#rows").textContent).toContain("Card #0");
}, 12000);

test("web snapshot previews use an isolated document with scripts and remote resources blocked", async () => {
  const db = server();
  db.snapshot = '<h1>Archived</h1><script>parent.alert("unexpected")</script>';
  const { click, $, count } = mount();
  await count(1);
  await waitFor(() => expect($("#cards .chip.snap")).toBeTruthy());
  click("#cards .chip.snap");
  await waitFor(() => expect($(".driveSnapshot iframe")).toBeTruthy());
  const preview = $(".driveSnapshot iframe") as HTMLIFrameElement;
  expect(preview.getAttribute("sandbox")).toBe("");
  expect(preview.srcdoc).toContain("default-src 'none'");
  expect(preview.srcdoc).toContain("Archived");
  click(".driveSnapshot button");
});

test("workspace cache paints before revalidation, checks both ETags and never crosses a new login", async () => {
  const { readForSearch, libraryCache } = await import("../../useBookmarkSync");
  server();
  await readForSearch("demo", "bookmarks");
  expect(libraryCache("demo", "other").read()).toBeUndefined();
  api.mockClear();
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  api.mockImplementation(async (url) => {
    if (/bookmarks\.(html|json)$/.test(String(url))) {
      await hold;
      return new Response(null, { status: 304 });
    }
    return new Response(null, { status: 404 });
  });
  const { $, count } = mount();
  await count(1);
  expect($("#cards h3").textContent).toBe("Guide");
  expect($("#createBtn")).toHaveProperty("disabled", true);
  const requests = api.mock.calls.filter(([url]) =>
    /bookmarks\.(html|json)$/.test(String(url)),
  );
  expect(
    requests.map(([, init]) => new Headers(init?.headers).get("If-None-Match")),
  ).toEqual(['"1"', '"1"']);
  release();
  await waitFor(() =>
    expect($("#createBtn")).toHaveProperty("disabled", false),
  );
  expect(
    api.mock.calls.filter(([url]) => String(url).endsWith("snapshots.json")),
  ).toHaveLength(1);
  expect(
    libraryCache("demo", "bookmarks").read()?.model.bookmarks,
  ).toHaveLength(1);
  cleanup();
  clearCredentials();
  setCredentials({ username: "demo", password: "new password" });
  expect(libraryCache("demo", "bookmarks").read()).toBeUndefined();
});

test.each([true, false])(
  "web loads only verified local PNGs and tolerates an invalid icon index (valid=%s)",
  async (valid) => {
    server();
    const original = api.getMockImplementation()!;
    const png = readFileSync("extension/icons/icon32.png").toString("base64");
    api.mockImplementation(async (url, init) => {
      if (String(url).endsWith("davflare-favicons.json"))
        return Response.json(
          {
            version: 1,
            images: [valid ? png : "https://external.test/icon.svg"],
            sites: [["https://example.org", 0]],
          },
          { headers: { etag: '"icons"' } },
        );
      return original(url, init);
    });
    const { doc, $, count, click } = mount();
    await count(1);
    await waitFor(() =>
      expect(
        api.mock.calls.some(([url]) =>
          String(url).endsWith("davflare-favicons.json"),
        ),
      ).toBe(true),
    );
    for (const view of ["#viewList", "#viewGrid"]) {
      click(view);
      const img = doc.querySelector(".favicon img");
      if (valid)
        expect(img?.getAttribute("src")).toBe("data:image/png;base64," + png);
      else expect(img).toBeNull();
      expect($(".favicon .letter").textContent).toBe("G");
    }
    expect(
      api.mock.calls.every(
        ([url, init]) =>
          String(url).startsWith("http://localhost/webdav/") &&
          init?.method === "GET",
      ),
    ).toBe(true);
  },
);

const second = { ...guide, id: "second", title: "Second", url: "https://example.net/b#here", folder: "Work" };

test("card menu owns arrow keys, Escape restores focus and copy uses the selected URL", async () => {
  server([guide, second]);
  const { w, doc, $, click, count } = mount();
  await count(2);
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText } });
  const toggle = $(".card:has(.pick[aria-label='Second']) .cardMore");
  expect(toggle.getAttribute("aria-label")).toBe("More");
  expect($("#navAll").getAttribute("aria-current")).toBe("true");
  expect($("#syncInfo").getAttribute("role")).toBe("status");
  toggle.focus();
  toggle.click();
  const items = doc.querySelectorAll(".popMenu.open .menuItem");
  const press = (key: string) => doc.activeElement!.dispatchEvent(
    new w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
  expect(doc.activeElement).toBe(items[0]);
  press("ArrowUp");
  expect(doc.activeElement).toBe(items[items.length - 1]);
  press("ArrowDown");
  expect(doc.activeElement).toBe(items[0]);
  press("ArrowDown");
  expect(doc.activeElement).toBe(items[1]);
  press("ArrowUp");
  expect(doc.activeElement).toBe(items[0]);
  press("Escape");
  expect(doc.querySelector(".popMenu.open")).toBeNull();
  expect(doc.activeElement).toBe(toggle);
  toggle.click();
  click('.popMenu.open [aria-label="Copy link"]');
  expect(writeText.mock.calls).toEqual([[second.url]]);
});

test("move persists the chosen folder and editing rejects duplicate URLs without a write", async () => {
  const db = server([guide, second]);
  const { $, click, fill, submit, count } = mount();
  await count(2);
  const card = ".card:has(.pick[aria-label='Guide'])";
  click(card + " .cardMore");
  click('.popMenu.open [aria-label="Move to folder…"]');
  click('#moveFolderList [aria-selected="false"]');
  const saved = () => JSON.parse(db.json).bookmarks.find((row: typeof guide) => row.id === guide.id);
  await waitFor(() => expect(saved().folder).toBe("Work"));
  click(card + " .edit");
  fill("#tagUrlInput", second.url);
  submit("#tagForm");
  expect($("#tagError").textContent).toBeTruthy();
  expect($("#tagDialog").hasAttribute("open")).toBe(true);
  expect(db.writes).toHaveLength(2);
  fill("#tagUrlInput", "https://example.org/revised");
  fill("#tagTitleInput", "Revised");
  submit("#tagForm");
  await waitFor(() => expect(saved()).toMatchObject({ title: "Revised", url: "https://example.org/revised" }));
});

test.each(["Delete", "Backspace"])("%s only trashes selected entries outside text fields, then Undo persists", async key => {
  const db = server([guide, second]);
  const { w, $, click, count } = mount();
  await count(2);
  click('.pick[aria-label="Guide"]');
  const press = (target: HTMLElement) => target.dispatchEvent(new w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  press($("#search"));
  expect($("#confirmDialog").hasAttribute("open")).toBe(false);
  press($("#cards"));
  expect($("#confirmDialog").hasAttribute("open")).toBe(true);
  click("#confirmOk");
  await count(1);
  await waitFor(() => expect(db.writes).toHaveLength(2));
  expect($("#cards h3").textContent).toBe("Second");
  expect($("#undoToast").classList.contains("hidden")).toBe(false);
  click("#undoBtn");
  await count(2);
  await waitFor(() => expect(db.writes).toHaveLength(4));
  expect(JSON.parse(db.json).bookmarks.filter((row: {deleted?: boolean}) => row.deleted)).toEqual([]);
  expect($("#undoToast").classList.contains("hidden")).toBe(true);
});

test("deleting a parent counts nested bookmarks and Undo restores their folders", async () => {
  const db = server([guide, second].map(item => ({ ...item, folder: "Work/Sub" })));
  const { $, click, count } = mount();
  await count(2);
  click('.navTreeItem:has(.navLabel[title="Work"]) .navFolderMore');
  click('.popMenu.open [aria-label="Delete folder"]');
  expect($("#confirmText").textContent).toContain("2 bookmark(s)");
  click("#confirmOk");
  const paths = () => JSON.parse(db.json).bookmarks.map((row: {folder: string}) => row.folder || "");
  await waitFor(() => expect(paths()).toEqual(["", ""]));
  expect($("#undoToastMsg").textContent).toContain("2 bookmark(s)");
  click("#undoBtn");
  await waitFor(() => expect(paths()).toEqual(["Work/Sub", "Work/Sub"]));
  expect($('.navLabel[title="Work"]')).toBeTruthy();
});

test.each(["", "New title"])("adding a trashed URL with title '%s' restores its metadata", async title => {
  const db = server([{ ...guide, folder: "Docs", deleted: true, deletedAt: Date.now() }]);
  const { $, click, fill, submit, count } = mount();
  await count(0);
  fill("#search", "missing");
  await waitFor(() => expect($("#emptyState .emptyActions .primary")).toBeTruthy());
  click("#emptyState .emptyActions .primary");
  expect($("#addDialog").hasAttribute("open")).toBe(true);
  fill("#addUrl", guide.url);
  fill("#addTitleInput", title);
  submit("#addForm");
  await count(1);
  const rows = JSON.parse(db.json).bookmarks;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: guide.id, title: title || guide.title, folder: "Docs", tags: guide.tags, note: guide.note });
  expect(rows[0].deleted).toBeFalsy();
});

// #132: exercise the real library boot, event handlers, lock and paired writes.
test.each([
  { all: false, removed: 1, message: "Kept 1, moved 1 duplicate(s) to the trash." },
  { all: true, removed: 2, message: "Kept the oldest in 2 group(s), moved 2 duplicate(s) to the trash." },
])("duplicate cleanup updates the active panel on undo (all=$all)", async ({ all, removed, message }) => {
  const db = server([
    { ...guide, id: "a1", title: "A old", added: 1 },
    { ...guide, id: "a2", title: "A new", added: 2 },
    { ...guide, id: "b1", title: "B old", added: 3, url: "https://two.com/" },
    { ...guide, id: "b2", title: "B new", added: 4, url: "https://two.com" },
  ]);
  const { click, count, $, doc } = mount();
  const deleted = () => JSON.parse(db.json).bookmarks
    .filter((b: { deleted?: boolean }) => b.deleted)
    .map((b: { id: string }) => b.id).sort();
  const groups = (n: number) => {
    expect(doc.querySelectorAll("#dupList .dupGroup")).toHaveLength(n);
    expect($("#dupHint").textContent).toBe(n + " group(s) share the same URL.");
  };
  await count(4);
  click("#navDuplicates");
  groups(2);
  click(all ? "#dupKeepOldestAll" : "#dupList .dupActions button");
  const undo = $("#undoBtn") as HTMLButtonElement;
  expect(undo.disabled).toBe(true);
  undo.click();
  expect($("#undoToastMsg").textContent).toBe(message);
  await waitFor(() => expect($("#syncInfo").textContent).toBe(message));
  expect(undo.disabled).toBe(false);
  groups(2 - removed);
  expect(db.writes).toHaveLength(2);
  if (all) {
    expect(deleted()).toEqual(["a2", "b2"]);
    click("#navTrash");
    expect(doc.querySelectorAll("#trashList .trashRow")).toHaveLength(2);
  } else expect(deleted()).toHaveLength(1);
  undo.click();
  await waitFor(() => expect($("#syncInfo").textContent).toBe(`Restored ${removed} bookmark(s).`));
  expect(db.writes).toHaveLength(4);
  expect(deleted()).toEqual([]);
  if (all) {
    expect(doc.querySelectorAll("#trashList .trashRow")).toHaveLength(0);
    click("#navDuplicates");
  }
  groups(2);
});
