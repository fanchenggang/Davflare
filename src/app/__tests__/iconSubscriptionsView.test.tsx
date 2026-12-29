// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import IconSubscriptionsView from "../../IconSubscriptionsView";
import { authFetch } from "../auth";
import { listImages, renameImage, type HostedImage } from "../images";
import { setLang } from "../strings";
import { InMemoryBucket, basicAuthHeader, makeContext } from "../testInMemoryBucket";
import * as libraries from "../../../functions/api/icon-libraries";
import * as subscriptions from "../../../functions/api/icon-subscriptions";
import type { IconLibrary } from "../../../shared/iconLibrary";

vi.mock("../auth", () => ({ authFetch: vi.fn() }));
vi.mock("../images", () => ({ listImages: vi.fn(), renameImage: vi.fn() }));

const lib = "/api/icon-libraries";
const sub = "/api/icon-subscriptions";
const library = { name: "Example icons", description: "", icons: [] };
let bucket: InMemoryBucket;
const send = async (input: RequestInfo | URL, init?: RequestInit) => {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", basicAuthHeader());
  const request = new Request(new URL(String(input), "https://example.org"), { ...init, headers });
  const api = new URL(request.url).pathname === lib ? libraries : subscriptions;
  const handler =
    request.method === "GET"
      ? api.onRequestGet
      : request.method === "DELETE"
        ? api.onRequestDelete
        : api.onRequestPost;
  return handler(
    makeContext(request, {
      BUCKET: bucket.asBucket(),
      WEBDAV_USERNAME: "user",
      WEBDAV_PASSWORD: "pass",
    }),
  );
};
const saved = async () => ((await (await send(lib)).json()) as { libraries: IconLibrary[] }).libraries;
async function seed(publish = false) {
  const { library: item } = (await (
    await send(lib, { method: "POST", body: JSON.stringify(library) })
  ).json()) as { library: IconLibrary };
  if (publish)
    await send(sub + "?id=" + item.id, {
      method: "POST",
      headers: { "If-Match": '"' + item.etag + '"' },
    });
  return (await saved())[0];
}
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const input = (name: string) => screen.getByRole("textbox", { name });
const change = (name: string, value: string) => fireEvent.change(input(name), { target: { value } });
async function open(onNotify = vi.fn()) {
  const result = render(<IconSubscriptionsView onNotify={onNotify} />);
  await screen.findByRole("button", { name: "New library" });
  return result;
}

beforeEach(async () => {
  await setLang("en", false);
  bucket = new InMemoryBucket();
  vi.mocked(authFetch).mockReset().mockImplementation(send);
  vi.mocked(listImages).mockReset().mockResolvedValue({ sitesHost: null, images: [] });
  vi.mocked(renameImage).mockReset();
});
afterEach(() => vi.restoreAllMocks());
function hostedImage(id: string, name: string): HostedImage {
  return {
    id,
    name,
    url: "https://example.org/" + id + ".png",
    markdown: "",
    size: 1,
    uploaded: "2026-01-01",
    contentType: "image/png",
  };
}

test("wait for creation and save, then explicitly publish the saved version", async () => {
  const view = await open();
  expect(button("Publish subscription")).toBeDisabled();
  click("New library");
  await waitFor(() => expect(button("Publish subscription")).toBeEnabled());
  change("Library name", "Fresh icons");
  expect(button("Publish subscription")).toBeDisabled();
  expect(
    screen.getByText("Save the library before publishing or updating the link"),
  ).toBeInTheDocument();
  click("Save library");
  await waitFor(() => expect(button("Publish subscription")).toBeEnabled());
  expect((await saved())[0].url).toBeNull();
  click("Publish subscription");
  await screen.findByRole("button", { name: "Update subscription" });
  const [item] = await saved();
  expect(await (await send(item.url!)).json()).toMatchObject({ name: "Fresh icons" });
  view.unmount();
  await open();
  expect(input("Library name")).toHaveValue("Fresh icons");
  expect(button("Update subscription")).toBeEnabled();
});

test("cancel never deletes a link, confirmation revokes only the public snapshot", async () => {
  const item = await seed(true);
  await open();
  change("Description", "my unsaved draft");
  click("Manage links");
  click("Delete");
  const confirmation = screen.getByRole("dialog", { name: "Delete this subscription link?" });
  expect(confirmation).toHaveTextContent(item.name);
  fireEvent.click(within(confirmation).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(confirmation).not.toBeInTheDocument());
  expect(vi.mocked(authFetch).mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
  click("Delete");
  click("Delete link");
  await screen.findByText("No subscription links yet");
  expect((await send(item.url!)).status).toBe(404);
  expect((await saved())[0]).toMatchObject({ ...library, url: null });
  fireEvent.click(await screen.findByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(input("Description")).toHaveValue("my unsaved draft");
});

test("failed creation leaves the previous selection and edited content paired", async () => {
  const item = await seed(true);
  const notice = vi.fn();
  await open(notice);
  change("Description", "unsaved");
  vi.mocked(authFetch).mockResolvedValueOnce(new Response("", { status: 409 }));
  click("New library");
  await waitFor(() => expect(notice).toHaveBeenCalledWith("Library name already exists", "error"));
  expect(input("Library name")).toHaveValue(item.name);
  expect(input("Description")).toHaveValue("unsaved");
  expect(await saved()).toEqual([item]);
  click("New library");
  await screen.findByDisplayValue("My icon library");
  click("New library");
  await screen.findByDisplayValue("My icon library 2");
  expect(await saved()).toHaveLength(3);
});

test("conflict preserves edits and refresh retrieves the other client's version", async () => {
  const item = await seed(true);
  await open();
  await send(lib + "?id=" + item.id, {
    method: "POST",
    headers: { "If-Match": '"' + item.etag + '"' },
    body: JSON.stringify({ ...library, description: "B" }),
  });
  change("Description", "A");
  click("Save library");
  await screen.findByText(/This library changed/);
  expect(input("Description")).toHaveValue("A");
  expect(button("Update subscription")).toBeDisabled();
  expect((await saved())[0].description).toBe("B");
  click("Refresh");
  await screen.findByDisplayValue("B");
});

test("failed delete retains both records, a confirmed retry removes both", async () => {
  const item = await seed(true);
  const onNotify = vi.fn();
  await open(onNotify);
  const remove = async () => {
    click("Delete library");
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete library" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  };
  vi.mocked(authFetch).mockResolvedValueOnce(new Response("", { status: 503 }));
  await remove();
  expect(onNotify).toHaveBeenCalledWith("Could not delete. Please try again.", "error");
  expect(await saved()).toEqual([item]);
  expect((await send(item.url!)).status).toBe(200);
  await remove();
  expect(await saved()).toEqual([]);
  expect((await send(item.url!)).status).toBe(404);
});

test("Japanese uses the real catalogs for empty state, image actions and link manager", async () => {
  await setLang("ja", false);
  vi.mocked(listImages).mockResolvedValue({ sitesHost: null, images: [hostedImage("one", "one.png")] });
  render(<IconSubscriptionsView onNotify={vi.fn()} />);
  await screen.findByText("ライブラリを作成またはインポート");
  expect(screen.getByText("画像ホスト")).toBeInTheDocument();
  expect(button("名前を変更")).toBeEnabled();
  click("購読リンクを管理");
  expect(screen.getByRole("dialog", { name: "購読リンクを管理" })).toBeInTheDocument();
});
test("imports a valid JSON library, exports the edited draft and rejects invalid data", async () => {
  const create = vi.fn(() => "blob:example");
  const revoke = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = create;
  URL.revokeObjectURL = revoke;
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.download).toBe(`${library.name}.json`);
  });
  try {
    const onNotify = vi.fn();
    await open(onNotify);
    fireEvent.click(screen.getByRole("button", { name: "Import JSON" }));
    const dialog = within(screen.getByRole("dialog"));
    const input = dialog.getByRole("textbox");
    const submit = dialog.getByRole("button", { name: "Import" });
    fireEvent.change(input, { target: { value: "{}" } });
    fireEvent.click(submit);
    expect(onNotify).toHaveBeenCalledWith("Invalid JSON library", "error");
    const icon = { name: "app.png", url: "https://example.org/app.png" };
    fireEvent.change(input, { target: { value: JSON.stringify({ ...library, icons: [icon] }) } });
    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await saved()).toMatchObject([{ ...library, icons: [{ ...icon, name: "app" }] }]);
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Edited draft" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Export JSON" }));
    expect(download).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: "application/json" }));
    expect(revoke).toHaveBeenCalledWith("blob:example");
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});

test("adds hosted images individually and in bulk, and can remove and rename them", async () => {
  const first = hostedImage("one", "one.png");
  const second = hostedImage("two", "two.png");
  vi.mocked(listImages).mockResolvedValue({ sitesHost: null, images: [first, second] });
  vi.mocked(renameImage).mockResolvedValue({ ...second, name: "renamed.png" });
  await open();
  fireEvent.click(screen.getByRole("button", { name: "New library" }));
  await screen.findByDisplayValue("My icon library");
  const row = (name: string) => within(screen.getByRole("link", { name }).closest("li")!);
  await screen.findByRole("link", { name: first.name });
  fireEvent.click(row(first.name).getByRole("button", { name: "Add" }));
  fireEvent.click(row(first.name).getByRole("button", { name: "Remove" }));
  fireEvent.click(row(second.name).getByRole("checkbox"));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
  fireEvent.click(screen.getByRole("button", { name: "Add selected" }));
  fireEvent.click(screen.getByRole("button", { name: "Save library" }));
  await waitFor(() => expect(button("Publish subscription")).toBeEnabled());
  expect((await saved())[0].icons).toEqual([
    { name: "one", url: first.url },
    { name: "two", url: second.url },
  ]);
  fireEvent.click(row(second.name).getByRole("button", { name: "Rename" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "renamed.jpg" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("link", { name: "renamed.png", hidden: true })).toBeInTheDocument();
  expect(renameImage).toHaveBeenCalledWith(second.id, "renamed");
});

test("failed fetch and failed save can be retried without losing changes", async () => {
  const onNotify = vi.fn();
  vi.mocked(authFetch).mockRejectedValueOnce(new Error("offline"));
  render(<IconSubscriptionsView onNotify={onNotify} />);
  await screen.findByText("Could not load libraries");
  click("Refresh");
  await screen.findByRole("button", { name: "Save library" });
  click("Save library");
  expect(onNotify).toHaveBeenCalledWith("Enter a library name", "error");
  change("Library name", "First draft");
  vi.mocked(authFetch).mockRejectedValueOnce(new Error("offline"));
  click("Save library");
  await waitFor(() => expect(onNotify).toHaveBeenCalledWith("Could not save library", "error"));
  expect(input("Library name")).toHaveValue("First draft");
  expect(await saved()).toEqual([]);
  click("Save library");
  await waitFor(() => expect(button("Publish subscription")).toBeEnabled());
  expect(await saved()).toMatchObject([{ name: "First draft", url: null }]);
});

test("switching between libraries publishes only the selected revision", async () => {
  const item = await seed();
  const onNotify = vi.fn();
  await open(onNotify);
  click("New library");
  await screen.findByDisplayValue("My icon library");
  fireEvent.mouseDown(screen.getByRole("combobox"));
  fireEvent.click(await screen.findByRole("option", { name: item.name }));
  await screen.findByDisplayValue(item.name);
  click("Publish subscription");
  await screen.findByRole("button", { name: "Update subscription" });
  const records = await saved();
  expect(records.find((x) => x.id === item.id)?.url).toBeTruthy();
  expect(records.find((x) => x.id !== item.id)?.url).toBeNull();
});
