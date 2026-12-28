import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import WorkspaceHome from "../../WorkspaceHome";
import { setLang } from "../strings";
import { authFetch } from "../auth";
import { readForSearch } from "../../useBookmarkSync";
import { listSites } from "../sites";

vi.mock("../auth", async () => ({
  ...(await vi.importActual("../auth")),
  authFetch: vi.fn(),
}));
vi.mock("../features", () => ({
  useFeatures: () => ({ flags: { sites: true }, config: { username: "demo" } }),
}));
vi.mock("../sites", () => ({
  listSites: vi.fn(),
  siteUrl: (host: string, slug: string) => "https://" + slug + "." + host,
}));
const get = vi.mocked(authFetch);
const sites = vi.mocked(listSites);
function setup(populated = true) {
  const props = {
    user: "demo",
    recents: populated
      ? ["alpha", "beta"].map((name, i) => ({
          name,
          key: name,
          isDir: i === 0,
          at: 100,
        }))
      : [],
    shortcuts: populated ? [{ name: "Docs", path: "docs/" }] : [],
    openRecent: vi.fn(),
    openFolder: vi.fn(),
    search: vi.fn(),
    library: vi.fn(),
    navigate: vi.fn(),
    upload: vi.fn(),
    clear: vi.fn(),
  };
  render(<WorkspaceHome {...props} />);
  return props;
}
const books = JSON.stringify({
  version: 1,
  bookmarks: [
    { id: "a", title: "Guide", url: "https://docs.test/", added: 5 },
    { id: "b", title: "News", url: "https://news.test/", added: 4 },
    {
      id: "c",
      title: "Gone",
      url: "https://gone.test/",
      deleted: true,
      deletedAt: 5,
    },
  ],
});
beforeEach(() => {
  setLang("zh");
  get
    .mockReset()
    .mockImplementation(
      async (url) =>
        new Response(String(url).endsWith(".json") ? books : "", {
          headers: { etag: '"1"' },
        }),
    );
  sites
    .mockReset()
    .mockResolvedValue({
      sitesHost: "example.org",
      sites: [{ slug: "travel", spa: false, stats: null }],
    } as Awaited<ReturnType<typeof listSites>>);
});
test("workspace actions and live content are scoped to the signed-in user", async () => {
  const actions = setup();
  expect((await screen.findByText("Guide")).closest("a")).toHaveAttribute(
    "href",
    "https://docs.test/",
  );
  expect(screen.queryByText("Gone")).toBeNull();
  expect(screen.getByText("travel").closest("a")).toHaveAttribute(
    "href",
    "https://travel.example.org",
  );
  for (const label of [
    "启动页设置",
    "常用文件夹",
    "搜索文件、书签和命令",
    "Docs",
    "beta",
    "清除记录",
    "最近收藏",
    "上传到根目录",
    "站点",
  ])
    fireEvent.click(screen.getByText(label));
  expect(actions.navigate.mock.calls.map(([r]) => r.kind)).toEqual([
    "settings",
    "folder",
    "sites",
  ]);
  for (const action of [
    actions.search,
    actions.openRecent,
    actions.clear,
    actions.library,
    actions.upload,
    actions.openFolder,
  ])
    expect(action).toHaveBeenCalledTimes(1);
  expect((await readForSearch("demo", "notes")).pending).toBe(false);
  expect(get.mock.calls.every(([, init]) => init?.method === "GET")).toBe(true);
});
test("failed panels retry independently without sample data", async () => {
  setLang("en");
  get.mockImplementation(async () => new Response("", { status: 503 }));
  sites
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValue({ sites: [], sitesHost: null });
  const actions = setup(false);
  await screen.findByText("Retry");
  get.mockImplementation(
    async (url) =>
      new Response(
        String(url).endsWith(".json")
          ? JSON.stringify({ version: 1, bookmarks: [] })
          : "",
        { headers: { etag: '"2"' } },
      ),
  );
  fireEvent.click(screen.getByText("Retry"));
  fireEvent.click(screen.getByText("Retry loading sites"));
  await screen.findByText(/Add links in the library/);
  await screen.findByText(/Publish an album/);
  fireEvent.click(screen.getByText("Open drive"));
  expect(actions.navigate).toHaveBeenCalledWith({ kind: "folder", path: "" });
});
test("search uses a pending copy before requesting the server", async () => {
  const factory = window.DavflareDav;
  const original = factory.createDavClient;
  const pending = vi
    .spyOn(factory, "createDavClient")
    .mockImplementation((cfg) => ({
      ...original(cfg),
      pendingWrite: async () => ({ revision: "v1", json: books }),
    }));
  try {
    const result = await readForSearch("demo", "bookmarks");
    expect(result.pending).toBe(true);
    expect(result.entries[0].title).toBe("Guide");
    expect(get).not.toHaveBeenCalled();
  } finally {
    pending.mockRestore();
  }
});

test.each(["en","zh"] as const)("no library requests or cross-account data on disabled modules in %s",lang=>{
  setLang(lang);
  render(<WorkspaceHome user="someone-else" recents={[]} shortcuts={[]} openRecent={vi.fn()} openFolder={vi.fn()} search={vi.fn()} upload={vi.fn()} clear={vi.fn()} navigate={vi.fn()}/>);
  expect(screen.getByText(lang==="zh"?"搜索文件和命令":"Search files and actions")).toBeVisible();
  expect(get).not.toHaveBeenCalled();
  expect(sites).not.toHaveBeenCalled();
});
test("retry Chinese sites independently and keep a failed search read-only",async()=>{
  get.mockImplementation(async()=>new Response("",{status:403}));
  sites.mockRejectedValueOnce(Error("offline")).mockResolvedValue({sites:[],sitesHost:null});
  setup(false);
  fireEvent.click(await screen.findByText("重新加载站点"));
  await screen.findByText("从文件夹发布相册或知识库。");
  await screen.findByText("重试");
  await expect(readForSearch("demo","private")).rejects.toThrow();
  expect(get.mock.calls.every(([,init])=>init?.method==="GET")).toBe(true);
});
