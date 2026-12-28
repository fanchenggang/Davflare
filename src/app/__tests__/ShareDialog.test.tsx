import { vi, type Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ShareDialog from "../../ShareDialog";
import { createShare, listShares, revokeShare } from "../share";
import { setLang, strings, translate } from "../strings";
import { FileItem, ShareInfo } from "../types";

vi.mock("../share", async () => {
  const actual = await vi.importActual("../share");
  return {
    ...actual,
    createShare: vi.fn(),
    listShares: vi.fn(),
    revokeShare: vi.fn(),
  };
});

const mockCreateShare = createShare as unknown as Mock;
const mockListShares = listShares as unknown as Mock;
const mockRevokeShare = revokeShare as unknown as Mock;

const file: FileItem = {
  key: "a.txt",
  name: "a.txt",
  isDir: false,
  size: 1,
  uploaded: "",
  contentType: "text/plain",
};

const share: ShareInfo = {
  token: "tok1",
  key: "a.txt",
  name: "a.txt",
  expiresAt: null,
  createdAt: "2026-01-01",
  url: "https://x.example/s/tok1",
};

beforeEach(() => {
  setLang("zh");
  mockCreateShare.mockReset();
  mockListShares.mockReset();
  mockRevokeShare.mockReset();
  mockListShares.mockResolvedValue([share]);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
});

describe("ShareDialog", () => {
  test("opens existing shares and creates a link", async () => {
    mockCreateShare.mockResolvedValue({ ...share, token: "tok2", url: "https://x.example/s/tok2" });
    const onNotify = vi.fn();
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={onNotify} />);

    await waitFor(() => expect(screen.getByText(share.url)).toBeInTheDocument());
    fireEvent.click(screen.getByText(strings.createShareLink));
    await waitFor(() => expect(mockCreateShare).toHaveBeenCalledWith("a.txt", undefined, undefined));
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("shareLinkCreated"), "success")
    );
  });

  test("listShares error notifies", async () => {
    mockListShares.mockRejectedValue(new Error("boom"));
    const onNotify = vi.fn();
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={onNotify} />);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("boom", "error"));
  });

  test("copy existing link", async () => {
    const onNotify = vi.fn();
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={onNotify} />);
    fireEvent.click(await screen.findByText(strings.copy));
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("linkCopied"), "success")
    );
  });

  test("revokes an existing share without closing via overlay", async () => {
    mockRevokeShare.mockResolvedValue(undefined);
    const onClose = vi.fn();
    const onNotify = vi.fn();
    render(<ShareDialog open file={file} onClose={onClose} onNotify={onNotify} />);
    const revoke = await screen.findByRole("button", { name: strings.revoke });
    fireEvent.click(revoke);
    expect(revoke).toBeDisabled();
    fireEvent.click(revoke);
    expect(mockRevokeShare).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockRevokeShare).toHaveBeenCalledWith("tok1"));
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("shareLinkRevoked"), "success")
    );
    expect(screen.getByRole("button", { name: strings.close })).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(share.url)).not.toBeInTheDocument();
  });

  test("create share failure notifies error", async () => {
    mockCreateShare.mockRejectedValue(new Error("create-fail"));
    const onNotify = vi.fn();
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={onNotify} />);
    await screen.findByText(share.url);
    fireEvent.click(screen.getByText(strings.createShareLink));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("create-fail", "error"));
  });

  test("copy failure notifies error", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    const onNotify = vi.fn();
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={onNotify} />);
    fireEvent.click(await screen.findByText(strings.copy));
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("copyFailed2"), "error")
    );
  });

  test("expiry and extract code passed to createShare", async () => {
    mockCreateShare.mockResolvedValue({ ...share, token: "tok3" });
    const onNotify = vi.fn();
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={onNotify} />);
    await screen.findByText(share.url);
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(screen.getByText(strings.apiExpiry1d));
    fireEvent.change(screen.getByLabelText(strings.extractCodeOptional), {
      target: { value: "abcd" },
    });
    fireEvent.click(screen.getByText(strings.createShareLink));
    await waitFor(() =>
      expect(mockCreateShare).toHaveBeenCalledWith("a.txt", 24, "abcd")
    );
  });

  test("revoke failure notifies and reloads", async () => {
    mockRevokeShare.mockRejectedValue(new Error("revoke-fail"));
    const onNotify = vi.fn();
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={onNotify} />);
    fireEvent.click(await screen.findByText(strings.revoke));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("revoke-fail", "error"));
    await waitFor(() => expect(mockListShares.mock.calls.length).toBeGreaterThan(1));
  });

  test("列表项展示倒计时/永久徽标", async () => {
    mockListShares.mockResolvedValue([
      share,
      {
        ...share,
        token: "tok-urgent",
        url: "https://x.example/s/tok-urgent",
        expiresAt: new Date(Date.now() + 3.5 * 60 * 60 * 1000).toISOString(),
      },
    ]);
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={vi.fn()} />);
    await screen.findByText(share.url);
    expect(screen.getByText(strings.shareNeverExpires)).toBeInTheDocument();
    const urgentChip = await screen.findByText(translate("shareExpiresIn", { time: "3 小时" }));
    expect(urgentChip.closest(".MuiChip-root")).toHaveClass("MuiChip-colorWarning");
  });

  test("每个分享带二维码入口且弹层渲染 dataURL 图片", async () => {
    render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={vi.fn()} />);
    await screen.findByText(share.url);
    const qrButtons = screen.getAllByRole("button", { name: strings.shareQrTitle });
    expect(qrButtons.length).toBeGreaterThan(0);
    fireEvent.click(qrButtons[0]);
    expect(await screen.findByRole("img", { name: strings.shareQrTitle })).toHaveAttribute(
      "src",
      expect.stringMatching(/^data:image\/png;base64,/)
    );
  });
});

import { fetchPath } from "../transfer";
vi.mock("../transfer", () => ({ fetchPath: vi.fn() }));
test("recipient preview is local, locked by code and retryable", async () => {
  const list = vi
    .mocked(fetchPath)
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce([file, { ...file, name: "sub", key: "sub", isDir: true }]);
  render(
    <ShareDialog
      open
      file={{ ...file, key: "docs", isDir: true }}
      onClose={vi.fn()}
      onNotify={vi.fn()}
    />,
  );
  const code = screen.getByLabelText(strings.extractCodeOptional);
  fireEvent.change(code, { target: { value: "private" } });
  fireEvent.click(screen.getByText("预览收件人视图"));
  expect(await screen.findByText("需要提取码")).toBeVisible();
  expect(list).not.toHaveBeenCalled();
  fireEvent.change(code, { target: { value: "" } });
  fireEvent.click(await screen.findByText("重新读取目录"));
  expect(await screen.findByText("sub/")).toBeVisible();
  expect(mockCreateShare).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("收起预览"));
  expect(screen.queryByText("sub/")).toBeNull();
});
test("limited file preview does not generate a link until confirmed", async () => {
  mockCreateShare.mockResolvedValue(share);
  render(<ShareDialog open file={file} onClose={vi.fn()} onNotify={vi.fn()} />);
  fireEvent.change(screen.getByLabelText(strings.limitDownloads), { target: { value: "2" } });
  fireEvent.click(screen.getByText("预览收件人视图"));
  expect(screen.getByText("仅供下载")).toBeVisible();
  expect(mockCreateShare).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(strings.createShareLink));
  await waitFor(() =>
    expect(mockCreateShare).toHaveBeenCalledWith(file.key, undefined, undefined, 2),
  );
});

vi.mock("../../AuthThumbnail", () => ({
  default: () => <span>Stored thumbnail</span>,
  LazyThumbnail: () => <span>Lazy thumbnail</span>,
}));
test("English image preview hides thumbnails behind an access code or limit", async () => {
  setLang("en");
  const sample = {
    ...file,
    name: "photo.jpg",
    key: "photo.jpg",
    contentType: "image/jpeg",
    thumbnail: "digest",
  };
  const view = render(<ShareDialog open file={sample} onClose={vi.fn()} onNotify={vi.fn()} />);
  fireEvent.click(screen.getByText("Preview as recipient"));
  expect(await screen.findByText("Stored thumbnail")).toBeVisible();
  const input = screen.getByLabelText(strings.limitDownloads);
  fireEvent.change(input, { target: { value: "1000001" } });
  expect(input).toHaveValue("");
  fireEvent.change(input, { target: { value: "1" } });
  expect(screen.queryByText("Stored thumbnail")).toBeNull();
  expect(screen.getByText("Download only")).toBeVisible();
  fireEvent.change(screen.getByLabelText(strings.extractCodeOptional), {
    target: { value: "secret" },
  });
  expect(screen.getByText("Access code required")).toBeVisible();
  fireEvent.click(screen.getByText("Hide preview"));
  view.rerender(
    <ShareDialog
      open
      file={{ ...sample, thumbnail: undefined }}
      onClose={vi.fn()}
      onNotify={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText("Preview as recipient"));
  expect(await screen.findByText("Lazy thumbnail")).toBeVisible();
  expect(mockCreateShare).not.toHaveBeenCalled();
});
test.each(["en", "zh"] as const)("empty directory preview in %s", async (lang) => {
  setLang(lang);
  vi.mocked(fetchPath).mockResolvedValueOnce([{ ...file, name: "_$flaredrive$" }]);
  render(
    <ShareDialog
      open
      file={{ ...file, key: "empty", isDir: true }}
      onClose={vi.fn()}
      onNotify={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText(lang === "zh" ? "预览收件人视图" : "Preview as recipient"));
  expect(await screen.findByText(lang === "zh" ? "空文件夹" : "Empty folder")).toBeVisible();
  expect(mockCreateShare).not.toHaveBeenCalled();
});
