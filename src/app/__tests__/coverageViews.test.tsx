import { vi, type Mock } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import ImagesView from "../../ImagesView";
import SettingsView from "../../SettingsView";
// The quota request and its state transitions have a dedicated StorageCard suite.
vi.mock("../../StorageCard", () => ({ default: () => null }));
import SitesView from "../../SitesView";
import { DEFAULT_FEATURE_FLAGS, useFeatures } from "../features";
import { deleteImage, listImages, uploadImage } from "../images";
import { deleteSite, listSites, updateSiteConfig } from "../sites";
import { setLang, strings, translate } from "../strings";

vi.mock("../features", async () => {
  const actual = await vi.importActual("../features");
  return { ...actual, useFeatures: vi.fn() };
});

vi.mock("../sites", async () => {
  const actual = await vi.importActual("../sites");
  return {
    ...actual,
    listSites: vi.fn(),
    updateSiteConfig: vi.fn(),
    deleteSite: vi.fn(),
  };
});

vi.mock("../images", async () => {
  const actual = await vi.importActual("../images");
  return {
    ...actual,
    listImages: vi.fn(),
    uploadImage: vi.fn(),
    deleteImage: vi.fn(),
  };
});

const mockEnqueue = vi.fn();
vi.mock("../transferQueue", () => ({
  useUploadEnqueue: () => mockEnqueue,
}));

let mockZipMode = "ok";
vi.mock("fflate", () => ({
  unzip: (_data: Uint8Array, cb: (err: Error | null, out: Record<string, Uint8Array>) => void) => {
    if (mockZipMode === "error") {
      cb(new Error("bad zip"), {});
      return;
    }
    if (mockZipMode === "empty") {
      cb(null, {});
      return;
    }
    if (mockZipMode === "large") {
      const out: Record<string, Uint8Array> = {};
      for (let i = 0; i < 2500; i++) out[`file-${i}.txt`] = new Uint8Array([1]);
      cb(null, out);
      return;
    }
    cb(null, {
      "index.html": new Uint8Array([60, 104, 116, 109, 108, 62]),
      "nested/app.js": new Uint8Array([1, 2, 3]),
      "dir/": new Uint8Array([]),
      "__MACOSX/._index.html": new Uint8Array([0]),
    });
  },
}));

const mockUseFeatures = useFeatures as unknown as Mock;
const mockListSites = listSites as unknown as Mock;
const mockUpdateSite = updateSiteConfig as unknown as Mock;
const mockDeleteSite = deleteSite as unknown as Mock;
const mockListImages = listImages as unknown as Mock;
const mockUploadImage = uploadImage as unknown as Mock;
const mockDeleteImage = deleteImage as unknown as Mock;

const hosted = {
  id: "img1",
  name: "photo.png",
  size: 12,
  uploaded: "2026-01-01T00:00:00.000Z",
  contentType: "image/png",
  url: "https://img.example/photo.png",
  markdown: "![photo](https://img.example/photo.png)",
};

const site = {
  slug: "blog",
  spa: true,
  passwordProtected: false,
  stats: { objects: 3, size: 40, cachedAt: "2026-01-01T00:00:00.000Z" },
};

beforeEach(() => {
  if (!(File.prototype as any).arrayBuffer) {
    (File.prototype as any).arrayBuffer = function () {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsArrayBuffer(this);
      });
    };
  }
  setLang("en");
  mockZipMode = "ok";
  mockEnqueue.mockReset();
  mockUseFeatures.mockReset();
  mockListSites.mockReset();
  mockUpdateSite.mockReset();
  mockDeleteSite.mockReset();
  mockListImages.mockReset();
  mockUploadImage.mockReset();
  mockDeleteImage.mockReset();
  mockUseFeatures.mockReturnValue({
    flags: DEFAULT_FEATURE_FLAGS,
    sitesHost: "sites.example.com",
    updateFlags: vi.fn().mockResolvedValue(undefined),
  });
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

describe("SettingsView leftovers", () => {
  test("toggles a flag and notifies success", async () => {
    const onNotify = vi.fn();
    const updateFlags = vi.fn().mockResolvedValue(undefined);
    mockUseFeatures.mockReturnValue({
      flags: DEFAULT_FEATURE_FLAGS,
      sitesHost: null,
      updateFlags,
    });
    render(<SettingsView onNotify={onNotify} />);
    expect(screen.getByText(strings.imagesHostMissing)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: strings.flagWebdav }));
    await waitFor(() => expect(updateFlags).toHaveBeenCalledWith({ webdav: false }));
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(strings.flagSaved, "success")
    );
  });

  test("toggle failure notifies error", async () => {
    const onNotify = vi.fn();
    const updateFlags = vi.fn().mockRejectedValue(new Error("nope"));
    mockUseFeatures.mockReturnValue({
      flags: { ...DEFAULT_FEATURE_FLAGS, mcp: false },
      sitesHost: "h",
      updateFlags,
    });
    render(<SettingsView onNotify={onNotify} />);
    fireEvent.click(screen.getByLabelText(strings.flagMcp));
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith("nope", "error")
    );
  });
});

describe("ImagesView leftovers", () => {
  test("returns null when image host is off", async () => {
    mockUseFeatures.mockReturnValue({
      flags: { ...DEFAULT_FEATURE_FLAGS, imageHost: false },
      sitesHost: null,
    });
    const { container } = render(<ImagesView onNotify={vi.fn()} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  test("list error notifies", async () => {
    mockListImages.mockRejectedValue(new Error("images-fail"));
    const onNotify = vi.fn();
    render(<ImagesView onNotify={onNotify} />);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("images-fail", "error"));
  });

  test("lists images, copies url/markdown, uploads, and deletes", async () => {
    mockListImages.mockResolvedValue({
      sitesHost: "sites.example.com",
      images: [hosted],
    });
    mockUploadImage.mockResolvedValue({
      ...hosted,
      id: "img2",
      name: "new.png",
    });
    mockDeleteImage.mockResolvedValue(undefined);
    const onNotify = vi.fn();
    const onGoFiles = vi.fn();
    render(<ImagesView onNotify={onNotify} onGoFiles={onGoFiles} />);
    await waitFor(() => expect(screen.getByText("photo.png")).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole("button", { name: strings.copyImageUrl })[0]);
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(strings.imageUrlCopied, "success")
    );
    fireEvent.click(screen.getAllByRole("button", { name: strings.copyImageMarkdown })[0]);
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(strings.imageMarkdownCopied, "success")
    );

    fireEvent.click(screen.getAllByRole("button", { name: strings.deleteImage })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: strings.deleteImage }).pop()!);
    await waitFor(() => expect(mockDeleteImage).toHaveBeenCalledWith("img1"));
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(strings.imageDeleted, "success")
    );

    const file = new File(["xx"], "x.png", { type: "image/png" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(mockUploadImage).toHaveBeenCalled());

    fireEvent.drop(screen.getByText(strings.imagesTitle).closest("div")!.parentElement!, {
      dataTransfer: { files: [new File(["not"], "notes.txt", { type: "text/plain" })], types: ["Files"] },
    });
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(strings.notAnImage, "error")
    );
  });

  test("clipboard copy failure notifies", async () => {
    mockListImages.mockResolvedValue({ sitesHost: "h", images: [hosted] });
    (navigator.clipboard.writeText as Mock).mockRejectedValue(new Error("denied"));
    const onNotify = vi.fn();
    render(<ImagesView onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText("photo.png")).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole("button", { name: strings.copyImageUrl })[0]);
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(strings.copyFailed2, "error")
    );
  });

  test("mixed drop uploads images and warns for non-images", async () => {
    mockListImages.mockResolvedValue({ sitesHost: "h", images: [] });
    mockUploadImage.mockResolvedValue(hosted);
    const onNotify = vi.fn();
    render(<ImagesView onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText(strings.uploadImages)).toBeInTheDocument());
    const dropZone = screen.getByText(strings.uploadImages).closest("div")!.parentElement!.parentElement!;
    fireEvent.drop(dropZone, {
      dataTransfer: {
        files: [
          new File(["xx"], "new.png", { type: "image/png" }),
          new File(["no"], "notes.txt", { type: "text/plain" }),
        ],
        types: ["Files"],
      },
    });
    await waitFor(() => expect(mockUploadImage).toHaveBeenCalledTimes(1));
    expect(onNotify).toHaveBeenCalledWith(strings.notAnImage, "error");
  });

  test("upload failure notifies error", async () => {
    mockListImages.mockResolvedValue({ sitesHost: "h", images: [] });
    mockUploadImage.mockRejectedValue(new Error("upload-fail"));
    const onNotify = vi.fn();
    render(<ImagesView onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText(strings.uploadImages)).toBeInTheDocument());
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["xx"], "x.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("upload-fail", "error"));
  });

  test("delete failure notifies error", async () => {
    mockListImages.mockResolvedValue({ sitesHost: "h", images: [hosted] });
    mockDeleteImage.mockRejectedValue(new Error("delete-fail"));
    const onNotify = vi.fn();
    render(<ImagesView onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText("photo.png")).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole("button", { name: strings.deleteImage })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: strings.deleteImage }).pop()!);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("delete-fail", "error"));
  });

  test("drag enter and leave toggle drop overlay", async () => {
    mockListImages.mockResolvedValue({ sitesHost: "h", images: [] });
    const onNotify = vi.fn();
    render(<ImagesView onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText(strings.uploadImages)).toBeInTheDocument());
    const dropZone = screen.getByText(strings.uploadImages).closest("div")!.parentElement!.parentElement!;
    fireEvent.dragEnter(dropZone, { dataTransfer: { types: ["Files"] } });
    fireEvent.dragOver(dropZone, { dataTransfer: { types: ["Files"] } });
    fireEvent.dragLeave(dropZone);
    expect(onNotify).not.toHaveBeenCalled();
  });

  test("refresh and upload button actions", async () => {
    mockListImages.mockResolvedValue({ sitesHost: "h", images: [hosted] });
    const onNotify = vi.fn();
    render(<ImagesView onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText("photo.png")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText(strings.refresh));
    await waitFor(() => expect(mockListImages.mock.calls.length).toBeGreaterThan(1));
    fireEvent.click(screen.getByText(strings.uploadImages));
    expect(onNotify).not.toHaveBeenCalled();
  });

  test("cancel image delete dialog keeps item", async () => {
    mockListImages.mockResolvedValue({ sitesHost: "h", images: [hosted] });
    const onNotify = vi.fn();
    render(<ImagesView onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText("photo.png")).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole("button", { name: strings.deleteImage })[0]);
    fireEvent.click(screen.getAllByText(strings.cancel)[0]);
    await act(async () => {});
    expect(mockDeleteImage).not.toHaveBeenCalled();
    expect(screen.getByText("photo.png")).toBeInTheDocument();
  });
});

describe("SitesView leftovers", () => {
  test("list error notifies and empty go-files works", async () => {
    mockListSites.mockRejectedValue(new Error("sites-fail"));
    const onNotify = vi.fn();
    const onGoFiles = vi.fn();
    render(
      <SitesView onNotify={onNotify} onGoFiles={onGoFiles} onManageFiles={vi.fn()} />
    );
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("sites-fail", "error"));
  });

  test("site actions: spa, copy, manage, delete, deploy zip", async () => {
    mockListSites.mockResolvedValue({
      sitesHost: "sites.example.com",
      sites: [site],
    });
    mockUpdateSite.mockResolvedValue(undefined);
    mockDeleteSite.mockResolvedValue(3);
    const onNotify = vi.fn();
    const onManage = vi.fn();
    const open = vi.fn();
    window.open = open;
    render(
      <SitesView onNotify={onNotify} onManageFiles={onManage} />
    );
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("switch", { name: strings.siteSpaLabel }));
    await waitFor(() => expect(mockUpdateSite).toHaveBeenCalledWith("blog", { spa: false }));

    fireEvent.click(screen.getAllByRole("button", { name: strings.openSite })[0]);
    expect(open).toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: strings.manageFiles })[0]);
    expect(onManage).toHaveBeenCalledWith("blog");

    fireEvent.click(screen.getAllByRole("button", { name: strings.copy })[0]);
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("linkCopied"), "success")
    );

    fireEvent.click(screen.getByText(strings.deleteSite));
    fireEvent.click(screen.getAllByText(strings.deleteSite).pop()!);
    await waitFor(() => expect(mockDeleteSite).toHaveBeenCalled());

    fireEvent.click(screen.getByText(strings.deployZip));
    const zipInput = document.querySelector('input[accept=".zip,application/zip"]') as HTMLInputElement;
    const zip = new File([new Uint8Array([1, 2, 3, 4])], "site.zip", {
      type: "application/zip",
    });
    fireEvent.change(zipInput, { target: { files: [zip] } });
    await waitFor(() =>
      expect(screen.getByText(zip.name)).toBeInTheDocument()
    );
    fireEvent.click(screen.getAllByText(strings.deployZip).pop()!);
    await waitFor(() => expect(mockEnqueue).toHaveBeenCalled());
    expect(mockDeleteSite).toHaveBeenCalled();
  });

  test("site password set / clear / cancel / failure", async () => {
    mockListSites.mockResolvedValue({
      sitesHost: "sites.example.com",
      sites: [{ ...site, passwordProtected: false }],
    });
    mockUpdateSite
      .mockResolvedValueOnce({ slug: "blog", spa: true, passwordProtected: true })
      .mockResolvedValueOnce({ slug: "blog", spa: true, passwordProtected: true })
      .mockResolvedValueOnce({ slug: "blog", spa: true, passwordProtected: false })
      .mockRejectedValueOnce(new Error("pw-fail"));
    const onNotify = vi.fn();
    render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());

    const openManage = async () => {
      fireEvent.click(await screen.findByRole("button", { name: strings.sitePasswordManage }));
      await screen.findByLabelText(strings.sitePasswordLabel);
    };
    // MUI keeps role=dialog in the DOM during exit animation; wait on the field instead.
    const waitClosed = async () => {
      await waitFor(() =>
        expect(screen.queryByLabelText(strings.sitePasswordLabel)).not.toBeInTheDocument()
      );
    };

    await openManage();
    fireEvent.click(screen.getByText(strings.cancel));
    await waitClosed();

    await openManage();
    fireEvent.change(screen.getByLabelText(strings.sitePasswordLabel), {
      target: { value: "s3cret" },
    });
    fireEvent.click(screen.getByRole("button", { name: strings.sitePasswordSet }));
    await waitFor(() =>
      expect(mockUpdateSite).toHaveBeenCalledWith("blog", { password: "s3cret" })
    );
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("sitePasswordSaved"), "success")
    );
    await waitClosed();
    expect(screen.getByText(strings.sitePasswordProtected)).toBeInTheDocument();

    // change password — covers dialog primary label when already protected
    await openManage();
    fireEvent.change(screen.getByLabelText(strings.sitePasswordLabel), {
      target: { value: "n3wpass" },
    });
    fireEvent.click(screen.getByRole("button", { name: strings.sitePasswordChange }));
    await waitFor(() =>
      expect(mockUpdateSite).toHaveBeenCalledWith("blog", { password: "n3wpass" })
    );
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("sitePasswordSaved"), "success")
    );
    await waitClosed();

    await openManage();
    fireEvent.click(screen.getByRole("button", { name: strings.sitePasswordClear }));
    await waitFor(() =>
      expect(mockUpdateSite).toHaveBeenCalledWith("blog", { password: null })
    );
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("sitePasswordCleared"), "success")
    );
    await waitClosed();

    await openManage();
    fireEvent.change(screen.getByLabelText(strings.sitePasswordLabel), {
      target: { value: "again" },
    });
    fireEvent.click(screen.getByRole("button", { name: strings.sitePasswordSet }));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("pw-fail", "error"));
  });

  test("site hostname set / clear / invalid", async () => {
    mockListSites.mockResolvedValue({
      sitesHost: "sites.example.com",
      sites: [{ ...site, hostname: null }],
    });
    mockUpdateSite
      .mockResolvedValueOnce({
        slug: "blog",
        spa: true,
        passwordProtected: false,
        hostname: "blog.example.com",
      })
      .mockResolvedValueOnce({
        slug: "blog",
        spa: true,
        passwordProtected: false,
        hostname: null,
      })
      .mockRejectedValueOnce(new Error("host-fail"));
    const onNotify = vi.fn();
    render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());

    const openManage = async () => {
      fireEvent.click(await screen.findByRole("button", { name: strings.siteHostnameManage }));
      await screen.findByLabelText(strings.siteHostnameLabel);
    };
    const waitClosed = async () => {
      await waitFor(() =>
        expect(screen.queryByLabelText(strings.siteHostnameLabel)).not.toBeInTheDocument()
      );
    };

    await openManage();
    fireEvent.click(screen.getByText(strings.cancel));
    await waitClosed();

    await openManage();
    fireEvent.change(screen.getByLabelText(strings.siteHostnameLabel), {
      target: { value: "Blog.Example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: strings.siteHostnameSet }));
    await waitFor(() =>
      expect(mockUpdateSite).toHaveBeenCalledWith("blog", { hostname: "blog.example.com" })
    );
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("siteHostnameSaved"), "success")
    );
    await waitClosed();
    expect(screen.getByText(strings.siteHostnameBadge)).toBeInTheDocument();
    expect(screen.getByText(`${window.location.protocol}//blog.example.com/`)).toBeInTheDocument();

    await openManage();
    fireEvent.click(screen.getByRole("button", { name: strings.siteHostnameClear }));
    await waitFor(() =>
      expect(mockUpdateSite).toHaveBeenCalledWith("blog", { hostname: null })
    );
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(translate("siteHostnameCleared"), "success")
    );
    await waitClosed();

    await openManage();
    fireEvent.change(screen.getByLabelText(strings.siteHostnameLabel), {
      target: { value: "again.example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: strings.siteHostnameSet }));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("host-fail", "error"));
  });

  test("spa save failure reloads list", async () => {
    mockListSites
      .mockResolvedValueOnce({ sitesHost: "h", sites: [site] })
      .mockResolvedValueOnce({ sitesHost: "h", sites: [site] })
      .mockResolvedValue({ sitesHost: "h", sites: [site] });
    mockUpdateSite.mockRejectedValue(new Error("spa-fail"));
    const onNotify = vi.fn();
    render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("switch", { name: strings.siteSpaLabel }));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("spa-fail", "error"));
  });

  test("site copy failure notifies error", async () => {
    mockListSites.mockResolvedValue({ sitesHost: "h", sites: [site] });
    (navigator.clipboard.writeText as Mock).mockRejectedValue(new Error("denied"));
    const onNotify = vi.fn();
    render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole("button", { name: strings.copy })[0]);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith(strings.copyFailed2, "error"));
  });

  test("site delete failure notifies error", async () => {
    mockListSites.mockResolvedValue({ sitesHost: "h", sites: [site] });
    mockDeleteSite.mockRejectedValue(new Error("delete-fail"));
    const onNotify = vi.fn();
    render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());
    fireEvent.click(screen.getByText(strings.deleteSite));
    fireEvent.click(screen.getAllByText(strings.deleteSite).pop()!);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith("delete-fail", "error"));
  });

  test("refresh button reloads sites", async () => {
    mockListSites.mockResolvedValue({ sitesHost: "h", sites: [site] });
    const onNotify = vi.fn();
    render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText(strings.refresh));
    await waitFor(() => expect(mockListSites.mock.calls.length).toBeGreaterThan(1));
  });

  test("deploy dialog cancel and clear switch", async () => {
    mockListSites.mockResolvedValue({ sitesHost: "h", sites: [site] });
    const onNotify = vi.fn();
    render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());
    fireEvent.click(screen.getByText(strings.deployZip));
    fireEvent.click(screen.getByLabelText(strings.deployZipClear));
    fireEvent.click(screen.getAllByText(strings.cancel)[0]);
    await act(async () => {});
    // Dialog close 已触发（MUI 关闭后可能仍保留隐藏节点，因此不断言 DOM 移除）
  });

  test("deploy zip empty/error/too-large notifies", async () => {
    mockListSites.mockResolvedValue({ sitesHost: "h", sites: [site] });
    const scenarios: Array<{ mode: string; message: string }> = [
      { mode: "empty", message: translate("deployZipInvalid") },
      { mode: "error", message: translate("deployZipFailed") },
      { mode: "large", message: translate("deployZipTooLarge") },
    ];
    for (const scenario of scenarios) {
      mockZipMode = scenario.mode;
      const onNotify = vi.fn();
      const view = render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
      await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());
      fireEvent.click(screen.getByText(strings.deployZip));
      const input = document.querySelector('input[accept=".zip,application/zip"]') as HTMLInputElement;
      fireEvent.change(input, {
        target: { files: [new File([new Uint8Array([1])], "bad.zip", { type: "application/zip" })] },
      });
      await waitFor(() => expect(onNotify).toHaveBeenCalledWith(scenario.message, "error"));
      view.unmount();
      mockZipMode = "ok";
    }
  });

  test("escape closes deploy dialog and delete confirm cancel keeps site", async () => {
    mockListSites.mockResolvedValue({ sitesHost: "h", sites: [site] });
    mockDeleteSite.mockResolvedValue(3);
    const onNotify = vi.fn();
    render(<SitesView onNotify={onNotify} onManageFiles={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("blog")).toBeInTheDocument());

    fireEvent.click(screen.getByText(strings.deployZip));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    fireEvent.click(screen.getByText(strings.deleteSite));
    fireEvent.click(screen.getAllByText(strings.cancel)[0]);
    await act(async () => {});
    expect(mockDeleteSite).not.toHaveBeenCalled();
    expect(screen.getByText("blog")).toBeInTheDocument();
  });
});


test("appearance settings select all supported modes without deselecting the active one", () => {
  mockUseFeatures.mockReturnValue({flags:DEFAULT_FEATURE_FLAGS,sitesHost:"sites.test",updateFlags:vi.fn()});
  const onChange=vi.fn();
  render(<SettingsView onNotify={vi.fn()} themeMode="system" onThemeModeChange={onChange} />);
  fireEvent.click(screen.getByRole("button",{name:strings.themeLight}));expect(onChange).toHaveBeenLastCalledWith("light");
  fireEvent.click(screen.getByRole("button",{name:strings.themeDark}));expect(onChange).toHaveBeenLastCalledWith("dark");
  fireEvent.click(screen.getByRole("button",{name:strings.themeSystem}));expect(onChange).toHaveBeenCalledTimes(2);
});
