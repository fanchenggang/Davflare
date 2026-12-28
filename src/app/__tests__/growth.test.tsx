import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import OrganizeDialog, { validateFolders, modelURL, moveFiles } from "../../OrganizeDialog";
import VaultPublish from "../../VaultPublish";
import { setLang } from "../strings";
import { authFetch } from "../auth";
import { copyPaste, fetchPath } from "../transfer";
const owner = { username: "owner" };
vi.mock("../auth", () => ({ getCredentials: () => owner, authFetch: vi.fn() }));
vi.mock("../transfer", () => ({ copyPaste: vi.fn(), fetchPath: vi.fn() }));
vi.mock("../../PublishDocsDialog", () => ({
  default: ({ source, onClose }: { source: { files: { key: string }[] }; onClose: () => void }) => (
    <button onClick={onClose}>{source.files.map((f) => f.key).join()}</button>
  ),
}));
const items = [{ id: "Vault/note.md", label: "note.md" }];
beforeEach(() => {
  setLang("en");
  vi.resetAllMocks();
});
afterEach(() => vi.unstubAllGlobals());
test("validate the endpoint and reject unsafe, missing or reordered model output", () => {
  for (const url of ["http://unsafe.test", "https://u:p@example.org", "https://example.org/?secret"])
    expect(() => modelURL(url)).toThrow();
  expect(modelURL("http://127.0.0.1:1234/v1/")).toBe("http://127.0.0.1:1234/v1/chat/completions");
  for (const folder of ["../", "bad/sub", "sites", "", 12, " x", "..."])
    expect(() => validateFolders([{ index: 0, folder }], items)).toThrow();
  expect(() => validateFolders([], items)).toThrow();
  expect(() => validateFolders([{ index: 1, folder: "Hello" }], items)).toThrow();
});
test("AI sends only labels and waits for explicit selection before applying", async () => {
  const apply = vi.fn(async () => []),
    close = vi.fn();
  const post = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            { message: { content: JSON.stringify({ items: [{ index: 0, folder: "Work" }] }) } },
          ],
        }),
      ),
    );
  vi.stubGlobal("fetch", post);
  render(<OrganizeDialog items={items} onClose={close} onApply={apply} files />);
  const fields = screen.getAllByRole("textbox");
  fireEvent.change(fields[0], { target: { value: "https://model.example/v1" } });
  fireEvent.change(fields[1], { target: { value: "chat" } });
  fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "secret" } });
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Send names for suggestions"));
  await screen.findByText(/Check the model/);
  fireEvent.click(screen.getByText("Send names for suggestions"));
  const box = await screen.findByRole("checkbox");
  expect(post.mock.calls[0][1].body).not.toMatch(/Vault|secret/);
  expect(post.mock.calls[0][1].body).toContain("note.md");
  expect(screen.getByText("Apply (0)")).toBeDisabled();
  fireEvent.click(box);
  fireEvent.click(box);
  fireEvent.click(box);
  fireEvent.click(screen.getByText("Apply (1)"));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(apply).toHaveBeenCalledWith([{ ...items[0], folder: "Work" }]);
});
test("move safely creates folders, checks existing collections and reports collisions", async () => {
  const file = { ...items[0], folder: "Work" };
  vi.mocked(authFetch)
    .mockResolvedValueOnce(new Response(null, { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 405 }))
    .mockResolvedValueOnce(new Response("<d:collection/>", { status: 207 }))
    .mockResolvedValue(new Response(null, { status: 403 }));
  expect(await moveFiles([file])).toEqual([]);
  expect(copyPaste).toHaveBeenCalledWith(file.id, "Vault/Work/note.md", true, false);
  vi.mocked(copyPaste).mockRejectedValueOnce(Error());
  expect(await moveFiles([file])).toEqual([file.id]);
  expect(await moveFiles([file])).toEqual([file.id]);
  expect(await moveFiles([{ ...file, id: "sites/test/note.md" }])).toHaveLength(1);
});
test("vault check filters private files and requires selection", async () => {
  vi.mocked(fetchPath)
    .mockRejectedValueOnce(Error())
    .mockResolvedValue(
      ["note.md", "image.png", ".secret.md", "other.md"].map((name) => ({
        name,
        key: "Vault/" + name,
        size: 1,
        isDir: false,
        uploaded: "today",
        contentType: "",
      })),
    );
  render(<VaultPublish onNotify={vi.fn()} />);
  const check = screen.getByText("Check cloud notes");
  expect(check).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Vault" } });
  fireEvent.click(check);
  await screen.findByText(/Check WebDAV/);
  fireEvent.click(check);
  const boxes = await screen.findAllByRole("checkbox");
  expect(boxes).toHaveLength(2);
  fireEvent.click(boxes[0]);
  fireEvent.click(boxes[1]);
  fireEvent.click(boxes[1]);
  fireEvent.click(screen.getByText("Review publication (1)"));
  fireEvent.click(screen.getByText("Vault/note.md"));
  expect(screen.queryByText("Vault/note.md")).toBeNull();
});
