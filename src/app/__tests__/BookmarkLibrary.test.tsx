import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import BookmarkLibrary from "../../BookmarkLibrary";
import { setLang } from "../strings";
import {
  setBookmarkVisibility,
  useBookmarkVisibility,
} from "../bookmarkPreference";
import { authFetch } from "../auth";
vi.mock("../auth", () => ({ authFetch: vi.fn() }));
const api = vi.mocked(authFetch);
beforeEach(() => {
  setLang("en");
  api.mockReset();
  localStorage.removeItem("davflare.library.path.demo");
});
test("Web client opens an extension library, edits, adds, searches, trashes and restores", async () => {
  let json = JSON.stringify({
    version: 1,
    bookmarks: [
      {
        id: "b",
        title: "Guide",
        url: "https://example.org/",
        tags: ["docs"],
        reading: "later",
        note: "Note",
      },
    ],
  });
  api.mockImplementation(async (url, init) => {
    const side = String(url).endsWith(".json");
    if (init?.method === "PUT" && side) json = String(init.body);
    return new Response(side ? json : "", {
      status: 200,
      headers: { etag: '"1"' },
    });
  });
  const close = vi.fn();
  render(<BookmarkLibrary user="demo" close={close} />);
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await screen.findByText("Guide");
  click("Edit Guide");
  expect(document.activeElement).toBe(screen.getByLabelText("Title"));
  fireEvent.keyDown(screen.getByLabelText("Title"), { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Edit Guide" }),
  );
  click("Edit Guide");
  fill("Title", "Guide 2");
  fill("Folder", "Work");
  fill("Note", "Example");
  fill("Comma-separated tags", "foo, bar");
  click("Save");
  await screen.findByText("Guide 2");
  expect(JSON.parse(json).bookmarks[0]).toMatchObject({
    tags: ["foo", "bar"],
    reading: "later",
    folder: "Work",
  });
  click("Add bookmark");
  expect(document.activeElement).toBe(screen.getByLabelText("URL"));
  fill("URL", "file:///x");
  click("Save");
  expect(screen.getByRole("alert")).toBeTruthy();
  fill("URL", "https://example.org");
  click("Save");
  expect(screen.getByText(/Already saved/)).toBeTruthy();
  fill("URL", "https://new.example.org");
  fill("Title", "Other");
  click("Save");
  await screen.findByText("Other");
  click("foo");
  expect(screen.queryByText("Other")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
  click("Edit Other");
  click("Move to trash");
  await screen.findByText("Guide 2");
  click("Trash");
  click("Restore");
  await screen.findByText("0 bookmarks");
  click("All bookmarks");
  click("Add bookmark");
  click("Cancel");
  click("Reload");
  await screen.findByText("Other");
  click("Close");
  expect(close).toHaveBeenCalled();
});
test("scopes nested folder paths and reports conflict without overwriting draft", async () => {
  api.mockImplementation(
    async (url, init) =>
      new Response("", {
        status:
          init?.method === "PUT"
            ? 412
            : String(url).endsWith(".json")
              ? 404
              : 200,
        headers: { etag: '"abc"' },
      }),
  );
  render(<BookmarkLibrary user="demo" close={() => {}} />);
  await screen.findByText("0 bookmarks");
  const dir = screen.getByLabelText("Folder path");
  fireEvent.change(dir, { target: { value: "../bad" } });
  fireEvent.click(screen.getByText("Switch"));
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.change(dir, { target: { value: "qa/我的" } });
  fireEvent.click(screen.getByText("Switch"));
  await waitFor(() =>
    expect(
      api.mock.calls.some((c) =>
        String(c[0]).includes("qa/%E6%88%91%E7%9A%84/"),
      ),
    ).toBe(true),
  );
  await screen.findByText("0 bookmarks");
  fireEvent.click(screen.getByText("Add bookmark"));
  fireEvent.change(screen.getByLabelText("URL"), {
    target: { value: "https://safe.example.org/" },
  });
  fireEvent.click(screen.getByText("Save"));
  await screen.findByText(/Remote changed/);
  expect(screen.getByDisplayValue("https://safe.example.org/")).toBeTruthy();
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

test("merges repeated saves and all duplicates while keeping separate anchors", async () => {
  const url = "https://example.org/manual#api";
  let json = JSON.stringify({
    version: 1,
    bookmarks: [
      {
        id: "first",
        url,
        added: 1000,
        title: "Guide",
        tags: ["a"],
        note: "one",
      },
      { id: "copy", url, added: 2000, title: "Copy", tags: ["b"], note: "two" },
      {
        id: "install",
        url: "https://example.org/manual#install",
        title: "Install",
      },
    ],
  });
  api.mockImplementation(async (path, init) => {
    const side = String(path).endsWith(".json");
    if (init?.method === "PUT" && side) json = String(init.body);
    return new Response(side ? json : "", { headers: { etag: '"1"' } });
  });
  render(<BookmarkLibrary user="demo" close={() => {}} />);
  fireEvent.click(await screen.findByText("Merge duplicates"));
  await screen.findByText("Install");
  await waitFor(() => expect(screen.queryByText("Copy")).toBeNull());
  expect(JSON.parse(json).bookmarks[0]).toMatchObject({
    tags: ["a", "b"],
    note: "one\n\ntwo",
  });
  fireEvent.click(screen.getByText("Add bookmark"));
  fireEvent.change(screen.getByLabelText("URL"), { target: { value: url } });
  fireEvent.change(screen.getByLabelText("Note"), {
    target: { value: "three" },
  });
  fireEvent.click(screen.getByText("Save"));
  await screen.findByText(/Merged into the existing bookmark/);
  expect(JSON.parse(json).bookmarks[0].note).toBe("one\n\ntwo\n\nthree");
});

test("rejects oversized tags and leaves a duplicate group intact on overflow", async () => {
  const url = "https://example.org/tags";
  const json = JSON.stringify({
    version: 1,
    bookmarks: [
      {
        id: "a",
        url,
        title: "Original",
        added: 1,
        tags: Array.from({ length: 32 }, (_, i) => "tag" + i),
      },
      { id: "b", url, title: "Copy", added: 2, tags: ["extra"] },
    ],
  });
  api.mockImplementation(
    async (path) =>
      new Response(String(path).endsWith(".json") ? json : "", {
        headers: { etag: '"1"' },
      }),
  );
  render(<BookmarkLibrary user="demo" close={() => {}} />);
  fireEvent.click(await screen.findByText("Merge duplicates"));
  expect(screen.getByText(/Skipped 1 groups/)).toBeTruthy();
  expect(screen.getByText("2 bookmarks")).toBeTruthy();
  fireEvent.click(screen.getByText("Add bookmark"));
  fireEvent.change(screen.getByLabelText("URL"), { target: { value: url } });
  const field = screen.getByLabelText("Comma-separated tags");
  fireEvent.change(field, { target: { value: "a".repeat(65) } });
  fireEvent.click(screen.getByText("Save"));
  expect(screen.getByText(/Use up to 32/)).toBeTruthy();
  fireEvent.change(field, { target: { value: "new" } });
  fireEvent.click(screen.getByText("Save"));
  expect(screen.getByText(/Merge exceeds/)).toBeTruthy();
  expect(api.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
});

test("a damaged JSON file blocks editing until the user reloads", async () => {
  let corrupt = true;
  api.mockImplementation(
    async (path) =>
      new Response(
        String(path).endsWith(".json")
          ? corrupt
            ? "{"
            : '{"bookmarks":[]}'
          : "",
        { headers: { etag: '"1"' } },
      ),
  );
  render(<BookmarkLibrary user="demo" close={() => {}} />);
  await screen.findByText(/Check WebDAV folder/);
  expect(screen.getByRole("button", { name: "Add bookmark" })).toBeDisabled();
  corrupt = false;
  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Add bookmark" })).toBeEnabled(),
  );
});

test("preserves notes on a failed HTML write and retries after a partial metadata write", async () => {
  let step = 0;
  api.mockImplementation(async (path, init) => {
    const side = String(path).endsWith(".json");
    if (init?.method === "PUT") {
      if (step === 0 || (side && step === 1))
        return new Response("", { status: 500 });
      return new Response(null, { status: 204, headers: { etag: '"new"' } });
    }
    return new Response(side ? '{"bookmarks":[]}' : "", {
      headers: { etag: '"1"' },
    });
  });
  render(<BookmarkLibrary user="demo" close={() => {}} />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Add bookmark" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByText("Add bookmark"));
  fireEvent.change(screen.getByLabelText("URL"), {
    target: { value: "https://example.org/" },
  });
  fireEvent.change(screen.getByLabelText("Note"), {
    target: { value: "Keep me" },
  });
  fireEvent.click(screen.getByText("Save"));
  await screen.findByText(/Save failed/);
  step = 1;
  fireEvent.click(screen.getByText("Save"));
  await screen.findByText(/Retry to sync metadata/);
  expect(screen.getByLabelText("Note")).toHaveValue("Keep me");
  step = 2;
  fireEvent.click(screen.getByText("Save"));
  await screen.findByText("1 bookmark");
  expect(screen.getByText("Keep me")).toBeTruthy();
});
