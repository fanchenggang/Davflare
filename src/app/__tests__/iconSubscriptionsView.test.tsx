import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import IconSubscriptionsView from "../../IconSubscriptionsView";
import { authFetch } from "../auth";
import { listImages, renameImage, type HostedImage } from "../images";

vi.mock("../auth", () => ({ authFetch: vi.fn() }));
vi.mock("../images", () => ({ listImages: vi.fn(), renameImage: vi.fn() }));
vi.mock("../strings", () => ({ getLocale: () => "en" }));

const storageKey = "davflare.iconSubscriptions";
const linksKey = "davflare.iconSubscriptionLinks";
const library = { name: "Example icons", description: "", icons: [] };
const link = { id: "example-id", name: library.name, url: "https://example.org/subscription" };

beforeEach(() => {
  localStorage.clear();
  vi.mocked(authFetch).mockReset();
  vi.mocked(listImages).mockReset().mockResolvedValue({ sitesHost: null, images: [] });
  vi.mocked(renameImage).mockReset();
});

afterEach(() => vi.restoreAllMocks());

function hostedImage(id: string, name: string): HostedImage {
  return { id, name, url: `https://example.org/${id}.png`, markdown: "", size: 1, uploaded: "2026-01-01", contentType: "image/png" };
}

test("a draft can be saved and then published even when the library list starts empty", async () => {
  render(<IconSubscriptionsView onNotify={vi.fn()} />);
  const publish = screen.getByRole("button", { name: "Publish subscription" });
  expect(publish).toBeDisabled();
  expect(screen.getByRole("button", { name: "Export JSON" })).toBeEnabled();
  fireEvent.change(screen.getByRole("textbox", { name: "Library name" }), { target: { value: library.name } });
  fireEvent.click(screen.getByRole("button", { name: "Save library" }));
  expect(JSON.parse(localStorage.getItem(storageKey)!)[0]).toMatchObject({ name: library.name });
  expect(publish).toBeEnabled();
  vi.mocked(authFetch).mockResolvedValueOnce({ ok: true, json: async () => link } as Response);
  fireEvent.click(publish);
  expect(await screen.findByRole("button", { name: "Update subscription" })).toBeEnabled();
});

test("deleting a link requires confirmation and leaves the library intact", async () => {
  localStorage.setItem(storageKey, JSON.stringify([library]));
  localStorage.setItem(linksKey, JSON.stringify([link]));
  vi.mocked(authFetch).mockResolvedValueOnce({ ok: true } as Response);
  const onNotify = vi.fn();
  render(<IconSubscriptionsView onNotify={onNotify} />);
  fireEvent.click(screen.getByRole("button", { name: "Manage links" }));
  const deleteButton = () => within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" });
  fireEvent.click(deleteButton());
  const confirmation = screen.getByRole("dialog", { name: "Delete this subscription link?" });
  expect(confirmation).toHaveTextContent(library.name);
  expect(authFetch).not.toHaveBeenCalled();
  fireEvent.click(within(confirmation).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(confirmation).not.toBeInTheDocument());
  expect(authFetch).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem(linksKey)!)).toEqual([link]);
  fireEvent.click(deleteButton());
  fireEvent.click(within(screen.getByRole("dialog", { name: "Delete this subscription link?" })).getByRole("button", { name: "Delete link" }));
  expect(await screen.findByText("No subscription links yet")).toBeInTheDocument();
  expect(authFetch).toHaveBeenCalledTimes(1);
  expect(authFetch).toHaveBeenCalledWith(`/api/icon-subscriptions?id=${link.id}`, { method: "DELETE" });
  expect(JSON.parse(localStorage.getItem(linksKey)!)).toEqual([]);
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual([library]);
  expect(onNotify).toHaveBeenCalledWith("Subscription link deleted", "success");
});

test("imports a valid JSON library, exports the edited draft and rejects invalid data", async () => {
  const create = vi.fn(() => "blob:example");
  const revoke = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = create;
  URL.revokeObjectURL = revoke;
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.download).toBe(`${library.name}.json`);
  });
  try {
    const onNotify = vi.fn();
    render(<IconSubscriptionsView onNotify={onNotify} />);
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
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual([{ ...library, icons: [{ ...icon, name: "app" }] }]);
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), { target: { value: "Edited draft" } });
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
  render(<IconSubscriptionsView onNotify={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "New library" }));
  const row = (name: string) => within(screen.getByRole("link", { name }).closest("li")!);
  await screen.findByRole("link", { name: first.name });
  fireEvent.click(row(first.name).getByRole("button", { name: "Add" }));
  fireEvent.click(row(first.name).getByRole("button", { name: "Remove" }));
  fireEvent.click(row(second.name).getByRole("checkbox"));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
  fireEvent.click(screen.getByRole("button", { name: "Add selected" }));
  fireEvent.click(screen.getByRole("button", { name: "Save library" }));
  expect(JSON.parse(localStorage.getItem(storageKey)!)[0].icons).toEqual([
    { name: "one", url: first.url }, { name: "two", url: second.url },
  ]);
  fireEvent.click(row(second.name).getByRole("button", { name: "Rename" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "renamed.jpg" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("link", { name: "renamed.png", hidden: true })).toBeInTheDocument();
  expect(renameImage).toHaveBeenCalledWith(second.id, "renamed");
});

test("keeps the library if its link cannot be deleted, and removes both on retry", async () => {
  localStorage.setItem(storageKey, JSON.stringify([library]));
  localStorage.setItem(linksKey, JSON.stringify([link]));
  vi.mocked(authFetch).mockResolvedValueOnce({ ok: false } as Response).mockResolvedValueOnce({ ok: true } as Response);
  const onNotify = vi.fn();
  render(<IconSubscriptionsView onNotify={onNotify} />);
  const remove = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Delete library" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete library" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  };
  await remove();
  expect(onNotify).toHaveBeenCalledWith("Could not delete the subscription link", "error");
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual([library]);
  await remove();
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual([]);
  expect(JSON.parse(localStorage.getItem(linksKey)!)).toEqual([]);
});
