import {
  fireEvent,
  screen,
  render,
  waitFor,
  within,
  act,
  renderHook,
} from "@testing-library/react";
import Collections from "../../Collections";
import {
  CollectionShelf,
  Membership,
  AddMembers,
} from "../../CollectionControls";
import { authFetch } from "../auth";
import { setLang } from "../strings";
import { listCollections, mutate, request } from "../collections";
import { filterVisibleFiles } from "../useVisibleFiles";
import { useHashRoute } from "../route";
import type { Collection, Member } from "../../../shared/collections";

vi.mock("../auth", () => {
  const credentials = { username: "demo" };
  return {
    authFetch: vi.fn(),
    getApiBase: () => "https://demo.test",
    getCredentials: () => credentials,
  };
});
const fetcher = vi.mocked(authFetch);
const id = crypto.randomUUID();
const file: Member = {
  kind: "file",
  id: "item",
  identity: "first",
  title: "Private.pdf",
  key: "Trips/Private.pdf",
  size: 200,
};
const book: Member = {
  kind: "bookmark",
  id: "book",
  identity: "b",
  bookmarkId: "b",
  library: "links",
  title: "Guide",
  url: "https://example.org",
};
const image: Member = {
  kind: "file",
  id: "photo",
  identity: "c",
  title: "Kyoto.png",
  key: "Kyoto.png",
  size: 321,
  image: "image/png",
};
const initial: Collection = {
  schema: 1,
  id,
  revision: "v1",
  etag: '"1"',
  title: "Trip",
  updatedAt: new Date().toISOString(),
  pinned: true,
  items: [file, book, image],
};
const props = { go: vi.fn(), openFile: vi.fn(), openBooks: vi.fn() };
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
let doc: Collection;
let rows: Collection[];
beforeEach(() => {
  setLang("en");
  vi.clearAllMocks();
  doc = structuredClone(initial);
  rows = [doc];
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.spyOn(window, "open").mockReturnValue(null);
  fetcher.mockImplementation(async (url, init) => {
    if (String(url).includes("/webdav/"))
      return new Response("", { status: 404 });
    if (!init?.body)
      return response(
        String(url).includes("?id=")
          ? doc
          : {
              collections: rows.map((x) => ({
                ...x,
                count: x.items.length,
                refs: [JSON.stringify([file.key])],
              })),
            },
      );
    const body = JSON.parse(String(init.body));
    if (body.action === "preview")
      return response({
        review: "verified",
        items: doc.items.filter((x) => body.selection.includes(x.id)),
      });
    if (body.action === "publish") {
      expect(body.review).toBe("verified");
      doc.publication = {
        ...body,
        token: "secret",
        publishedAt: doc.updatedAt,
        items: doc.items.filter((x) => body.selection.includes(x.id)),
      };
    } else if (init.method === "DELETE") {
      if (String(url).includes("shares")) delete doc.publication;
      else doc.deleted = true;
    } else {
      if (body.title) doc.title = body.title;
      if (typeof body.pinned === "boolean") doc.pinned = body.pinned;
      if (body.remove)
        doc.items = doc.items.filter((x) => x.id !== body.remove);
      if (body.relink) doc.unavailable = [];
      if (body.order)
        doc.items = body.order.map((key: string) =>
          doc.items.find((x) => x.id === key),
        );
    }
    return response(doc);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

test("shelf, search, create and route preserve the selected collection", async () => {
  const shelf = render(<CollectionShelf go={props.go} />);
  fireEvent.click(await screen.findByText("Trip"));
  expect(props.go).toHaveBeenCalledWith({ kind: "collections", id });
  click(/View all/);
  shelf.unmount();
  const view = render(<Collections {...props} />);
  await screen.findByText("Trip");
  type("Find a collection", "absent");
  click("Clear search");
  click("New collection");
  type("Collection name", "Kyoto");
  fireEvent.keyDown(screen.getByLabelText("Collection name"), { key: "Enter" });
  await waitFor(() => expect(doc.title).toBe("Kyoto"));
  view.unmount();
  rows = [];
  render(<Collections {...props} />);
  await screen.findByText("Keep files and bookmarks together");
  fireEvent.click(screen.getAllByText("New collection").at(-1)!);
  click("Cancel");
  const { result } = renderHook(() => useHashRoute());
  act(() => result.current[1]({ kind: "collections", id }));
  await waitFor(() =>
    expect(result.current[0]).toMatchObject({ kind: "collections", id }),
  );
});
test("membership and partial association retry preserve the destination", async () => {
  const first = render(<Membership path={file.key} />);
  await screen.findByText("Trip");
  click("Add to collection");
  await screen.findByLabelText("Collection name");
  click("Cancel");
  first.unmount();
  const close = vi.fn();
  render(<AddMembers sources={[file, book]} close={close} />);
  type("Collection name", "Kyoto");
  await waitFor(() => expect(button("Confirm")).toBeEnabled());
  fetcher.mockResolvedValueOnce(
    response({ ...doc, failures: [1], duplicates: 1 }),
  );
  click("Confirm");
  await screen.findByText(/Already present/);
  await waitFor(() => expect(button("Retry failed only")).toBeEnabled());
  click("Retry failed only");
  await screen.findByText("Done");
  click("Done");
  expect(close).toHaveBeenCalled();
  const writes = fetcher.mock.calls.filter(([, opt]) => opt?.body);
  expect(JSON.parse(String(writes[1][1]?.body)).add).toEqual([book]);
});
test("owner controls, keyboard and file operations use references", async () => {
  render(<Collections {...props} id={id} />);
  await screen.findByText("Trip");
  click("Collections");
  click("Add from Files");
  click("Add from Bookmarks");
  expect(props.openBooks).toHaveBeenCalled();
  click("Private.pdf");
  click("Guide");
  expect(props.openFile).toHaveBeenCalledWith(file.key);
  expect(window.open).toHaveBeenCalledWith(
    book.url,
    "_blank",
    "noopener,noreferrer",
  );
  type("Search this collection", "missing");
  expect(screen.getByText("No matching items")).toBeVisible();
  type("Search this collection", "");
  click("Unpin");
  await screen.findByRole("button", { name: "Pin" });
  click("Rename");
  type("Collection name", "New trip");
  click("Confirm");
  await screen.findByText("New trip");
  await waitFor(() =>
    expect(
      screen.getAllByRole("button", { name: "Move down" })[0],
    ).toBeEnabled(),
  );
  fireEvent.click(screen.getAllByRole("button", { name: "Move down" })[0]);
  await waitFor(() => expect(doc.items[0].id).toBe(book.id));
  await waitFor(() =>
    expect(screen.getAllByRole("button", { name: "Move up" })[1]).toBeEnabled(),
  );
  fireEvent.click(screen.getAllByRole("button", { name: "Move up" })[1]);
  await waitFor(() => expect(doc.items[0].id).toBe(file.id));
  await waitFor(() =>
    expect(
      screen.getAllByRole("button", { name: "Remove from collection" })[0],
    ).toBeEnabled(),
  );
  fireEvent.click(
    screen.getAllByRole("button", { name: "Remove from collection" })[0],
  );
  await waitFor(() => expect(screen.queryByText("Private.pdf")).toBeNull());
  click("Delete collection");
  await waitFor(() => expect(doc.deleted).toBe(true));
});
test("review, publish, copy and revoke a selection without exposing private names", async () => {
  render(<Collections {...props} id={id} />);
  await screen.findByText("Trip");
  click("Share selection");
  const dialog = within(screen.getByRole("dialog"));
  expect(button(/Preview/)).toBeDisabled();
  type("Public title", "Public");
  fireEvent.click(dialog.getAllByRole("checkbox")[1]);
  fireEvent.click(dialog.getByLabelText("Show Davflare project link"));
  click(/Preview/);
  await dialog.findByText(/Estimated storage/);
  expect(dialog.queryByText(file.title)).toBeNull();
  click("Back");
  fireEvent.mouseDown(dialog.getByRole("combobox"));
  fireEvent.click(await screen.findByRole("option", { name: "Live sync" }));
  click(/Preview/);
  await dialog.findByText("Public");
  click(/Publish/);
  const link = await screen.findByRole("link", { name: "View page" });
  expect(link.getAttribute("href")).toContain("/showcase/" + id + "/secret");
  click("Copy link");
  await screen.findByText(/https:.*secret/);
  click("Revoke");
  await screen.findByText("Share selection");
  expect(doc.publication).toBeUndefined();
});
test("unavailable item can be reviewed and reconnected, failure keeps edits", async () => {
  setLang("zh");
  doc.unavailable = [file.id];
  render(<Collections {...props} id={id} />);
  await screen.findByText("无法核实原件");
  click("重新关联");
  await waitFor(() => expect(screen.queryByText("无法核实原件")).toBeNull());
  click("重命名");
  type("集合名称", "旅行");
  fetcher.mockResolvedValueOnce(response({}, 412));
  click("确认");
  await screen.findAllByText(/另一端已修改/);
  expect(screen.getByLabelText("集合名称")).toHaveValue("旅行");
  click("取消");
});
test("unsupported service, quota and stale versions remain distinct, lost responses reconcile once", async () => {
  for (const [status, error, message] of [
    [409, "published", "Revoke"],
    [409, "unavailable", "Sources"],
    [409, "", "Changed"],
    [507, "", "full"],
    [403, "", "permissions"],
    [413, "", "100"],
    [503, "", "verify"],
    [405, "", "update"],
  ] as const) {
    fetcher.mockResolvedValueOnce(response({ error }, status));
    await expect(request("/api/collections")).rejects.toThrow(message);
  }
  let revision = "";
  fetcher
    .mockImplementationOnce(async (_, init) => {
      revision = JSON.parse(String(init?.body)).mutationId;
      throw Error("timeout");
    })
    .mockImplementationOnce(async () => response({ ...doc, revision }));
  expect((await mutate(doc, { pinned: true })).revision).toBe(revision);
  rows = [
    { ...doc, pinned: false, title: "second" },
    doc,
    { ...doc, updatedAt: "2020" },
  ];
  expect((await listCollections()).at(-1)?.title).toBe("second");
});
test("file filters combine date and size, retaining search scope", () => {
  const small = {
    name: "File",
    key: "a",
    isDir: false,
    size: 1024,
    uploaded: new Date().toISOString(),
    contentType: "text/plain",
  };
  const big = { ...small, size: 10 * 1024 ** 2 };
  const args = {
    sortedFiles: [
      small,
      big,
      { ...small, isDir: true },
      { ...small, uploaded: "2020-01-01" },
    ],
    days: 7,
    debouncedSearch: "file",
    showHidden: false,
    typeFilter: "all",
    searchScope: "folder",
  } as const;
  expect(
    filterVisibleFiles({
      ...args,
      sortedFiles: [...args.sortedFiles],
      sizeBand: "small",
    }),
  ).toEqual([small]);
  expect(
    filterVisibleFiles({
      ...args,
      sortedFiles: [...args.sortedFiles],
      sizeBand: "large",
    }),
  ).toEqual([big]);
});

test("a URL with parameters needs fresh approval on every preview, changed content invalidates review", async () => {
  doc.items = [{ ...book, url: "https://example.org/guide?user=demo#p" }];
  render(<Collections {...props} id={id} />);
  await screen.findByText("Trip");
  click("Share selection");
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
  fetcher.mockResolvedValueOnce(
    response({ review: "old", items: [{ ...book, title: "replaced" }] }),
  );
  click(/Preview/);
  await screen.findByText(/Sources changed/);
  expect(screen.queryByRole("button", { name: /Publish/ })).toBeNull();
  click(/Preview/);
  const approve = await screen.findByLabelText(/I reviewed/);
  expect(button(/Publish/)).toBeDisabled();
  fireEvent.click(approve);
  expect(button(/Publish/)).toBeEnabled();
  click("Back");
  click(/Preview/);
  await screen.findByLabelText(/I reviewed/);
  expect(button(/Publish/)).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I reviewed/));
  fetcher.mockResolvedValueOnce(response({}, 507));
  click(/Publish/);
  await screen.findByText("Storage full");
  expect(doc.publication).toBeUndefined();
});
test("a failed collection list offers a retry without inventing an empty library", async () => {
  fetcher.mockResolvedValueOnce(new Response("unsupported"));
  render(<Collections {...props} />);
  await screen.findByText(/Check connection/);
  expect(screen.queryByText("Keep files and bookmarks together")).toBeNull();
  fireEvent.click(screen.getByText("Refresh"));
  await screen.findByText("Trip");
});
test("unsupported conditional writes and unverified versions explain their recovery paths", async () => {
  fetcher.mockResolvedValueOnce(response({ error: "conditional-write" }, 503));
  await expect(request("/api/collections")).rejects.toThrow("read-only");
  fetcher.mockResolvedValueOnce(response({ error: "snapshot-only" }, 409));
  await expect(request("/api/collection-shares")).rejects.toThrow("snapshot");
});

test("gallery, compact list, keyboard navigation, swipe and photo type filter", async () => {
  doc.items.push({ ...image, id: "other", title: "View.png", key: "View.png" });
  render(<Collections {...props} id={id} />);
  await screen.findByText("Trip");
  click("List view");
  expect(screen.queryByRole("button", { name: "Open Kyoto.png" })).toBeNull();
  click("Gallery view");
  fireEvent.mouseDown(screen.getByRole("combobox"));
  fireEvent.click(await screen.findByRole("option", { name: "Images" }));
  expect(screen.queryByText("Guide")).toBeNull();
  click("Open Kyoto.png");
  const dialog = await screen.findByRole("dialog");
  click("Next image");
  expect(within(dialog).getByText("View.png")).toBeVisible();
  click("Previous image");
  fireEvent.keyDown(dialog, { key: "ArrowLeft" });
  expect(within(dialog).getByText("View.png")).toBeVisible();
  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  const canvas = await within(dialog).findByText(/Photo unavailable/);
  fireEvent.touchStart(canvas, { touches: [{ clientX: 221 }] });
  fireEvent.touchEnd(canvas, { changedTouches: [{ clientX: 72 }] });
  expect(within(dialog).getByText("View.png")).toBeVisible();
  click("Close");
  expect(screen.queryByRole("dialog")).toBeNull();
  click("Kyoto.png");
  fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("owner confirmation and progress for batched unused copy cleanup", async () => {
  render(<Collections {...props} />);
  await screen.findByText("Trip");
  fetcher
    .mockResolvedValueOnce(response({ cursor: "", removed: 32 }))
    .mockResolvedValueOnce(response({ cursor: null, removed: 1 }));
  click("Clean up unused copies");
  await screen.findByText(/Copies removed · 33/);
  fetcher.mockResolvedValueOnce(response({}, 507));
  click("Clean up unused copies");
  await screen.findByText("Storage full");
});
