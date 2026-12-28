import { fireEvent, waitFor } from "@testing-library/dom";
import { vi } from "vitest";
import { instanceBadge } from "../../../extension/sponsorInstance.js";

const base = "https://drive.example.org";
const auth = "Basic " + btoa("account:demo");
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.replaceChildren();
});

test("only status is cached per instance, with refresh after reconnect and explicit revocation", async () => {
  let active = false;
  const request = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "PUT") active = true;
    if (init.method === "DELETE") active = false;
    return Response.json({ active });
  });
  vi.stubGlobal("fetch", request);
  const first = vi.fn(),
    second = vi.fn();
  const a = instanceBadge(base, auth, first);
  const b = instanceBadge(base, auth, second);
  await waitFor(() => expect(second).toHaveBeenCalledWith({ active: false, offline: false }));
  await a.change(" private-input ");
  expect(request).toHaveBeenCalledWith(
    base + "/api/sponsor",
    expect.objectContaining({
      method: "PUT",
      headers: expect.objectContaining({ Authorization: auth, "X-Davflare-UI": "1" }),
      redirect: "error",
      body: JSON.stringify({ sponsorKey: "private-input" }),
    }),
  );
  await waitFor(() => expect(second).toHaveBeenLastCalledWith({ active: true, offline: false }));
  expect(Object.values(localStorage)).toEqual(["1"]);
  request.mockRejectedValueOnce(new TypeError("offline"));
  await b.refresh();
  expect(second).toHaveBeenLastCalledWith({ active: true, offline: true });
  const other = vi.fn();
  request.mockRejectedValueOnce(new TypeError("offline"));
  const c = instanceBadge("https://other.example.org", auth, other);
  await waitFor(() => expect(other).toHaveBeenCalledWith({ active: false, offline: true }));
  c.stop();
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await b.refresh();
  expect(second).toHaveBeenLastCalledWith({ active: false, offline: true });
  window.dispatchEvent(new Event("online"));
  await waitFor(() => expect(second).toHaveBeenLastCalledWith({ active: true, offline: false }));
  request.mockResolvedValueOnce(new Response(null, { status: 400 }));
  await expect(a.change("invalid")).rejects.toThrow("400");
  await b.change(null);
  await waitFor(() => expect(first).toHaveBeenLastCalledWith({ active: false, offline: false }));
  expect(localStorage.length).toBe(0);
  a.stop();
  b.stop();
  request.mockClear();
  window.dispatchEvent(new Event("focus"));
  expect(request).not.toHaveBeenCalled();
});

test("a slow status check cannot undo activation or update a closed client", async () => {
  let resolve!: (r: Response) => void;
  const pending = new Promise<Response>((r) => {
    resolve = r;
  });
  const request = vi
    .fn()
    .mockReturnValueOnce(pending)
    .mockResolvedValue(Response.json({ active: true }));
  vi.stubGlobal("fetch", request);
  const notify = vi.fn();
  const client = instanceBadge(base, auth, notify);
  await client.change("valid");
  resolve(Response.json({ active: false }));
  await pending;
  await new Promise((r) => setTimeout(r, 0));
  expect(notify).toHaveBeenCalledTimes(1);
  expect(notify).toHaveBeenCalledWith({ active: true, offline: false });
  client.stop();
  await expect(client.change(null)).rejects.toThrow();
});

test("popup uses only the configured drive and clears a draft on switching to local or WebDAV", async () => {
  vi.resetModules();
  vi.stubGlobal("location", { protocol: "chrome-extension:" });
  let endpoint = base;
  vi.stubGlobal("librarySettings", async () => ({ instanceUrl: endpoint }));
  vi.stubGlobal("libraryCredentials", async () => ({ davUsername: "account", davPassword: "demo" }));
  const changes = { addListener: vi.fn(), removeListener: vi.fn() };
  const permissions = { contains: vi.fn().mockResolvedValue(true) };
  vi.stubGlobal("chrome", {
    permissions,
    storage: { local: { get: vi.fn().mockResolvedValue({}) }, onChanged: changes },
  });
  const request = vi.fn(async (_url: string, init: RequestInit) =>
    Response.json({ active: init.method === "PUT" }),
  );
  vi.stubGlobal("fetch", request);
  document.body.innerHTML = "<button data-sponsor></button>";
  const entry = "../../../extension/sponsorUi.js";
  await import(entry);
  const submit = document.querySelector<HTMLButtonElement>(".sp-submit")!;
  const field = document.querySelector("textarea")!;
  await waitFor(() => expect(submit.textContent).toContain("Activate drive"));
  expect(document.querySelector(".sp-scope")?.textContent).toContain(base);
  expect(permissions.contains).toHaveBeenCalledWith({ origins: [base + "/*"] });
  expect(request).toHaveBeenCalledWith(
    base + "/api/sponsor",
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: auth }),
    }),
  );
  field.value = "test";
  fireEvent.click(submit);
  await waitFor(() => expect(submit.textContent).toContain("Remove drive"));
  expect(field.value).toBe("");
  expect(field.hidden).toBe(true);
  expect(document.querySelector<HTMLElement>(".sp-apply")?.hidden).toBe(true);
  expect(document.querySelector<HTMLElement>(".sp-intro")?.hidden).toBe(true);
  expect(document.querySelector(".sp-title")?.textContent).toContain("Thank you");
  expect(document.querySelector(".sp-origin")?.textContent).toBe("drive.example.org");
  expect(document.querySelector(".sp-support")?.getAttribute("href")).toContain("/sponsor/center");
  vi.stubGlobal("confirm", () => false);
  fireEvent.click(submit);
  expect(request).toHaveBeenCalledTimes(2);
  vi.stubGlobal("confirm", () => true);
  fireEvent.click(submit);
  await waitFor(() => expect(submit.textContent).toContain("Activate drive"));
  expect(field.hidden).toBe(false);
  expect(document.querySelector<HTMLElement>(".sp-apply")?.hidden).toBe(false);
  const change = changes.addListener.mock.calls[0][0];
  request.mockClear();
  field.value = "unsent";
  endpoint = "webdav+https://dav.example.org";
  change({ instanceUrl: {} }, "sync");
  await waitFor(() => expect(submit.textContent).toContain("Activate offline"));
  expect(field.value).toBe("");
  endpoint = "local:";
  change({ localTrial: {} }, "local");
  await waitFor(() => expect(submit.disabled).toBe(false));
  endpoint = base;
  permissions.contains.mockResolvedValue(false);
  change({ instanceUrl: {} }, "sync");
  await waitFor(() => expect(submit.textContent).toContain("Retry sync"));
  expect(request).not.toHaveBeenCalled();
});
