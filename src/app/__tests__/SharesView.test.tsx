import { vi, type Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import SharesView from "../../SharesView";
import { listShares, revokeShare } from "../share";
import { setLang, strings, translate } from "../strings";
import { ShareInfo } from "../types";
import { formatDateTime } from "../utils";

vi.mock("../share", async () => {
  const actual = await vi.importActual("../share");
  return { ...actual, listShares: vi.fn(), revokeShare: vi.fn() };
});

const mockListShares = listShares as unknown as Mock;
const mockRevokeShare = revokeShare as unknown as Mock;

const share: ShareInfo = {
  token: "tok1",
  key: "a.txt",
  name: "notes.txt",
  expiresAt: null,
  createdAt: "2026-01-01",
  url: "https://x.example/s/tok1",
};

beforeEach(() => {
  setLang("zh");
  mockListShares.mockReset();
  mockRevokeShare.mockReset();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
});

describe("SharesView", () => {
  test("empty state and go to files", async () => {
    mockListShares.mockResolvedValue([]);
    const onGoFiles = vi.fn();
    render(<SharesView onNotify={vi.fn()} onGoFiles={onGoFiles} />);
    await waitFor(() => expect(screen.getByText(strings.emptyShares)).toBeInTheDocument());
    fireEvent.click(screen.getByText(strings.goToFiles));
    expect(onGoFiles).toHaveBeenCalled();
  });

  test("lists shares and copies", async () => {
    mockListShares.mockResolvedValue([share]);
    const onNotify = vi.fn();
    render(<SharesView onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText("notes.txt")).toBeInTheDocument());
    fireEvent.click(screen.getByText(strings.copy));
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("linkCopied"), "success")
    );
  });

  test("load error notifies", async () => {
    mockListShares.mockRejectedValue(new Error("nope"));
    const onNotify = vi.fn();
    render(<SharesView onNotify={onNotify} />);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("nope", "error"));
  });

  test("revoke error reloads", async () => {
    mockListShares.mockResolvedValue([share]);
    mockRevokeShare.mockRejectedValue(new Error("revoke-fail"));
    const onNotify = vi.fn();
    render(<SharesView onNotify={onNotify} />);
    fireEvent.click(await screen.findByText(strings.revoke));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("revoke-fail", "error"));
  });

  test("永不过期的分享显示永久有效徽标", async () => {
    mockListShares.mockResolvedValue([share]);
    render(<SharesView onNotify={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("notes.txt")).toBeInTheDocument());
    expect(screen.getByText(strings.shareNeverExpires)).toBeInTheDocument();
  });

  test("临期分享倒计时徽标用 warning 色", async () => {
    mockListShares.mockResolvedValue([
      {
        ...share,
        expiresAt: new Date(Date.now() + 90 * 60 * 1000).toISOString(),
      },
    ]);
    render(<SharesView onNotify={vi.fn()} />);
    await screen.findByText("notes.txt");
    const chip = await screen.findByText(translate("shareExpiresIn", { time: "90 分钟" }));
    expect(chip.closest(".MuiChip-root")).toHaveClass("MuiChip-colorWarning");
  });

  test("创建时间徽标：相对时间 + tooltip 绝对时间", async () => {
    const now = new Date();
    mockListShares.mockResolvedValue([{ ...share, createdAt: now.toISOString() }]);
    render(<SharesView onNotify={vi.fn()} />);
    await screen.findByText("notes.txt");
    const createdChip = screen.getByText(
      translate("shareCreatedAt", { time: translate("justNow") })
    );
    fireEvent.mouseOver(createdChip.closest(".MuiChip-root") as HTMLElement);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      formatDateTime(now.toISOString())
    );
  });

  test("旧记录无 createdAt 时不显示创建徽标", async () => {
    mockListShares.mockResolvedValue([{ ...share, createdAt: undefined }]);
    render(<SharesView onNotify={vi.fn()} />);
    await screen.findByText("notes.txt");
    expect(screen.queryByText(/创建于/)).not.toBeInTheDocument();
  });

  test("二维码按钮弹出含 dataURL 图片的 Popover", async () => {
    mockListShares.mockResolvedValue([share]);
    render(<SharesView onNotify={vi.fn()} />);
    await screen.findByText("notes.txt");
    fireEvent.click(screen.getByRole("button", { name: strings.shareQrTitle }));
    expect(await screen.findByText(strings.shareQrTitle)).toBeInTheDocument();
    const qrImage = await screen.findByRole("img", { name: strings.shareQrTitle });
    expect(qrImage.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
  });
});

it("renews selected links and reloads their settings", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response());
  try {
    mockListShares.mockResolvedValue([
      { ...share, expiresAt: "2026-01-01", track: true, limit: 10, downloads: 1, views: 2 },
    ]);
    render(<SharesView onNotify={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.click(screen.getByText(strings.renewLinks + " (1)"));
    await waitFor(() => expect(mockListShares).toHaveBeenCalledTimes(2));
    expect(request).toHaveBeenCalledWith(
      "/api/shares?token=tok1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ extendDays: 7 }) })
    );
    fireEvent.click(await screen.findByText(strings.linkOptions));
    fireEvent.click(screen.getByText(strings.save));
    await waitFor(() => expect(mockListShares).toHaveBeenCalledTimes(3));
  } finally {
    request.mockRestore();
    confirm.mockRestore();
  }
});
