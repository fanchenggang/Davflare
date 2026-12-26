import { render, fireEvent, screen } from "@testing-library/react";
import ProjectLinks, { newer } from "../../ProjectLinks";
import { setLang } from "../strings";
afterEach(() => vi.unstubAllGlobals());
test("release checks are user initiated and send no credentials", async () => {
  setLang("en");
  expect(newer("2.1.10", "2.1.9")).toBe(false);
  expect(newer("2.1.10", "2.1.10")).toBe(false);
  const load = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ tag_name: "extension-v99.1.1" }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValue(Response.json({ tag_name: "v1.0.0" }));
  vi.stubGlobal("fetch", load);
  render(<ProjectLinks />);
  expect(load).not.toHaveBeenCalled();
  const check = screen.getByText("Check GitHub for updates");
  fireEvent.click(check);
  await screen.findByText("Update available 99.1.1");
  expect(load.mock.calls[0][1]).toMatchObject({ referrerPolicy: "no-referrer", credentials: "omit" });
  fireEvent.click(check);
  await screen.findByText(/Check failed/);
  fireEvent.click(check);
  await screen.findByText("Up to date");
});

test.each([
  ["zh", "赞助作者"],
  ["en", "Sponsor the author"],
] as const)("sponsorship is an opt-in link in %s", (lang, label) => {
  setLang(lang);
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<ProjectLinks />);
  const link = screen.getByRole("link", { name: label });
  expect(link.getAttribute("href")).toBe("https://davflare.com/sponsor/?lang=" + lang);
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toContain("noreferrer");
  expect(request).not.toHaveBeenCalled();
});
