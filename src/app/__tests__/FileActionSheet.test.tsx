import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import FileActionSheet from "../../FileActionSheet";
import { strings } from "../strings";

// Exercise the bottom drawer, independent of jsdom's desktop default.
afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media, matches: media === "(max-width:600px)",
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
});

const file = { key: "notes.md", name: "notes.md", isDir: false, size: 1, uploaded: "", contentType: "text/markdown" };

test("phone drawer only offers publication actions supported by the selected resource", async () => {
  const onAction = vi.fn(), onClose = vi.fn();
  const props = { anchorPosition: null, onClose, onAction };
  const { rerender } = render(<FileActionSheet {...props} file={file} sitesEnabled />);
  expect(screen.getByText(file.name)).toBeVisible();
  expect(screen.queryByText(strings.collectFiles)).toBeNull();
  expect(screen.queryByText(strings.publishAsSite)).toBeNull();
  fireEvent.click(screen.getByText(strings.publishAsDocs));
  expect(onClose).toHaveBeenCalledOnce();
  expect(onAction).not.toHaveBeenCalled();
  await waitFor(() => expect(onAction).toHaveBeenCalledWith("publishDocs", file));
  const folder = { ...file, key: "docs", name: "docs", isDir: true };
  rerender(<FileActionSheet {...props} file={folder} shortcutPinned />);
  expect(screen.queryByText(strings.publishAsDocs)).toBeNull();
  expect(screen.getByText(strings.collectFiles)).toBeVisible();
  fireEvent.click(screen.getByText(strings.removeShortcut));
  expect(onAction).toHaveBeenLastCalledWith("shortcut", folder);
});
