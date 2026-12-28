import { fireEvent, waitFor } from "@testing-library/dom";
import { vi } from "vitest";
import {
  activeBadge,
  removeBadge,
  saveBadge,
  sponsorLink,
  subscribeBadge,
} from "../../../extension/sponsorStore.js";

const key = "davflare.sponsor.v1";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

test("badge changes notify subscribers until they unsubscribe and bad keys stay off disk", async () => {
  const update = vi.fn();
  const stop = subscribeBadge(update);
  expect(await activeBadge()).toBe(false);
  expect(await saveBadge("invalid")).toBe(false);
  expect(localStorage.getItem(key)).toBeNull();
  localStorage.setItem(key, "invalid");
  expect(await activeBadge()).toBe(false);
  window.dispatchEvent(new StorageEvent("storage", { key }));
  expect(update).toHaveBeenCalledTimes(1);
  await removeBadge();
  expect(localStorage.getItem(key)).toBeNull();
  expect(update).toHaveBeenCalledTimes(2);
  stop();
  window.dispatchEvent(new StorageEvent("storage", { key }));
  await removeBadge();
  expect(update).toHaveBeenCalledTimes(2);
});

test("an unavailable badge store does not block the sponsor entry", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("Storage disabled", "SecurityError");
  });
  expect(await activeBadge()).toBe(false);
  expect(sponsorLink(false)).toBe("https://davflare.com/sponsor/?lang=en");
});

test("sponsor dialog links to registration and support, rejects invalid input offline and clears it on close", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  document.documentElement.lang = "zh-CN";
  document.body.innerHTML = "<button data-sponsor></button>";
  // Load the extension entry after mounting its toolbar, as the popup does.
  const entry = "../../../extension/sponsorUi.js";
  await import(entry);
  const trigger = document.querySelector("button")!;
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => dialog.setAttribute("open", "");
  dialog.close = () => {
    dialog.removeAttribute("open");
    dialog.dispatchEvent(new Event("close"));
  };
  await waitFor(() => expect(trigger.textContent).toContain("赞助作者"));
  fireEvent.click(trigger);
  expect(dialog.open).toBe(true);
  expect(Array.from(dialog.querySelectorAll("a"), (a) => a.href)).toEqual([
    "https://davflare.com/sponsor/?lang=zh",
    "https://davflare.com/sponsor/center?lang=zh",
  ]);
  const field = dialog.querySelector("textarea")!;
  const status = dialog.querySelector("[role=status]")!;
  field.value = "invalid";
  document.documentElement.lang = "ko";
  await waitFor(() => expect(dialog.querySelector("a")?.href).toContain("?lang=ko"));
  expect(field.value).toBe("invalid");
  expect(trigger.textContent).toContain("후원");
  document.documentElement.lang = "zh-CN";
  await waitFor(() => expect(dialog.querySelector("a")?.href).toContain("?lang=zh"));
  fireEvent.click(dialog.querySelector(".sp-submit")!);
  await waitFor(() => expect(status.textContent).toContain("密钥无效"));
  expect(localStorage.getItem(key)).toBeNull();
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(dialog.querySelector(".sp-close")!);
  expect(dialog.open).toBe(false);
  expect(field.value).toBe("");
  expect(status.textContent).toBe("");
});

test("extension storage only notifies for local badge changes and removes its listener", async () => {
  const local = { get: vi.fn().mockResolvedValue({}), remove: vi.fn() };
  const onChanged = { addListener: vi.fn(), removeListener: vi.fn() };
  vi.stubGlobal("location", { protocol: "chrome-extension:" });
  vi.stubGlobal("chrome", { storage: { local, onChanged } });
  vi.resetModules();
  const store = await import("../../../extension/sponsorStore.js");
  expect(await store.activeBadge()).toBe(false);
  expect(local.get).toHaveBeenCalledWith(key);
  const update = vi.fn();
  const stop = store.subscribeBadge(update);
  const change = onChanged.addListener.mock.calls[0][0];
  change({ [key]: {} }, "sync");
  change({ unrelated: {} }, "local");
  expect(update).not.toHaveBeenCalled();
  change({ [key]: {} }, "local");
  expect(update).toHaveBeenCalledOnce();
  await store.removeBadge();
  expect(local.remove).toHaveBeenCalledWith(key);
  stop();
  expect(onChanged.removeListener).toHaveBeenCalledWith(change);
});
