import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import SponsorButton from "../../SponsorButton";
import { clearCredentials, setApiBase, setCredentials } from "../auth";
import { getLocale, setLang } from "../strings";
import { ids } from "../../../shared/i18n/resolve.mjs";
import { sponsorText } from "../../../extension/sponsorCopy.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearCredentials();
  setApiBase("");
  localStorage.clear();
});

test("all seven sponsor links follow the open dialog without resubmitting a key", async () => {
  await setLang("en");
  setCredentials({ username: "owner", password: "", session: "tab-session" });
  const writes: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (init.method === "PUT" || init.method === "DELETE") writes.push(init.method);
    return Response.json({ active: writes[writes.length - 1] === "PUT" });
  });
  vi.stubGlobal("confirm", () => true);
  render(<SponsorButton />);
  fireEvent.click(screen.getByRole("button"));
  fireEvent.click(await screen.findByText(sponsorText("en")("already")));
  const input = await screen.findByLabelText("Sponsor Key");
  fireEvent.change(input, { target: { value: "draft-key" } });
  for (const id of ids) {
    await act(async () => { await setLang(id); });
    expect(screen.getByLabelText("Sponsor Key")).toHaveValue("draft-key");
    expect(screen.getByRole("dialog").querySelectorAll("a[href]")).toHaveLength(2);
    for (const path of ["", "center"]) {
      expect(screen.getByRole("dialog").querySelector(
        'a[href="https://davflare.com/sponsor/' + path + '?lang=' + id + '"]',
      )).toBeTruthy();
    }
  }
  expect(writes).toEqual([]);
  fireEvent.click(screen.getByText(sponsorText(getLocale())("activateDrive")));
  await screen.findByText(sponsorText(getLocale())("driveActive"));
  for (const id of ids) {
    await act(async () => { await setLang(id); });
    expect(screen.getByText(sponsorText(id)("driveActive"))).toBeVisible();
  }
  fireEvent.click(screen.getByText(sponsorText(getLocale())("removeDrive")));
  await screen.findByLabelText("Sponsor Key");
  expect(writes).toEqual(["PUT", "DELETE"]);
});

test("web owner shares a badge, confirms removal and clears the dialog on logout", async () => {
  setLang("zh");
  setCredentials({ username: "owner", password: "", session: "tab-session" });
  let active = false;
  const request = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "PUT") {
      if (init.body === JSON.stringify({ sponsorKey: "bad" }))
        return new Response(null, { status: 400 });
      active = true;
    }
    if (init.method === "DELETE") active = false;
    return Response.json({ active });
  });
  vi.stubGlobal("fetch", request);
  render(<SponsorButton />);
  fireEvent.click(screen.getByRole("button", { name: /赞助作者/ }));
  fireEvent.click(await screen.findByText("已有 Sponsor Key？"));
  const input = await screen.findByLabelText("Sponsor Key");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "bad" } });
  fireEvent.click(screen.getByText("激活网盘徽章"));
  expect(await screen.findByRole("alert")).toHaveTextContent("密钥无效");
  fireEvent.change(input, { target: { value: "sample" } });
  fireEvent.click(screen.getByText("激活网盘徽章"));
  await screen.findByText(/感谢你的支持/);
  expect(request).toHaveBeenCalledWith(
    window.location.origin + "/api/sponsor",
    expect.objectContaining({
      method: "PUT",
      headers: expect.objectContaining({ Authorization: "Session tab-session" }),
    }),
  );
  expect(screen.queryByLabelText("Sponsor Key")).toBeNull();
  fireEvent.click(screen.getByText(/在本机使用暮光/));
  expect(screen.getByText("恢复默认配色")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("Davflare 赞助者")).toBeVisible();
  expect(screen.getByText("网盘徽章已激活")).toBeVisible();
  expect(screen.queryByText(/申请赞助/)).toBeNull();
  expect(screen.queryByText(/填写邮箱/)).toBeNull();
  expect(screen.getByRole("link", { name: "赞助者服务" })).toHaveAttribute(
    "href",
    "https://davflare.com/sponsor/center?lang=zh",
  );
  request.mockRejectedValueOnce(new TypeError("offline"));
  fireEvent.focus(window);
  const retry = await screen.findByRole("button", { name: "重试同步" });
  expect(screen.queryByText("网盘徽章已激活")).toBeNull();
  expect(screen.queryByText("移除网盘徽章")).toBeNull();
  fireEvent.click(retry);
  await screen.findByText("网盘徽章已激活");
  vi.stubGlobal("confirm", () => false);
  fireEvent.click(screen.getByText("移除网盘徽章"));
  expect(active).toBe(true);
  vi.stubGlobal("confirm", () => true);
  fireEvent.click(screen.getByText("移除网盘徽章"));
  await screen.findByLabelText("Sponsor Key");
  expect(active).toBe(false);
  await act(async () => clearCredentials());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
