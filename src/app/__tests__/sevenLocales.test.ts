import { ids, locales } from "../../../shared/i18n/resolve.mjs";
import { getLocale, setLang, translate, subscribeLang } from "../strings";
import { visitor, visitorLanguage } from "../../../functions/_locale";
import { collectLang, renderCollectMessage } from "../../../functions/_collectPage";
import { acceptListingLang, renderListingPage } from "../../../functions/webdav/listingPage";
import { renderAlbumPage, renderNavPage, renderDirPage, pageLang, pageLabel } from "../../../functions/sitePages";

afterEach(() => {
  vi.unstubAllGlobals();
  setLang("en");
  localStorage.removeItem("flaredrive.lang");
});

test("the latest language wins and host changes do not persist a Web preference", async () => {
  const seen: string[] = [];
  const off = subscribeLang(() => seen.push(getLocale()));
  try {
    await Promise.all([setLang("ko"), setLang("ru"), setLang("de")]);
    expect(seen).toEqual(["de"]);
    expect(translate("trash")).toBe("Papierkorb");
    await setLang("ja", false);
    expect(document.documentElement.lang).toBe("ja");
    expect(localStorage.getItem("flaredrive.lang")).toBe("de");
    await setLang("auto");
    expect(localStorage.getItem("flaredrive.lang")).toBeNull();
  } finally { off(); }
});

test("folder and file plural categories are independent", async () => {
  await setLang("ru");
  expect(translate("listingStats", {folders:21, files:22, size:"5 KB"})).toBe("21 папка · 22 файла · 5 KB");
  expect(translate("listingStats", {folders:0, files:11, size:"0 B"})).toBe("0 папок · 11 файлов · 0 B");
});

test.each(ids)("visitor and generated pages use %s without translating the owner's title", async id => {
  const tag = locales[id].tag;
  const req = new Request("https://example.invalid", { headers: {
    "Accept-Language": "fr-CA, " + tag + ";q=0.9, de;q=0, zh;q=0.2",
  }});
  for (const choose of [visitorLanguage, collectLang, acceptListingLang]) expect(choose(req)).toBe(id);
  expect(pageLang(tag)).toBe(id);
  const html = await renderCollectMessage("expired", id).text();
  expect(html).toContain('lang="' + tag + '"');
  expect(html).toContain(pageLabel(id,"collectPageExpiredTitle"));
  const listing = renderListingPage({lang:id,path:"",entries:[]});
  expect(listing).toContain(visitor[id].emptyFolder);
  const opts = {lang:id, title:"<Private & 私人>"};
  for (const page of [renderNavPage({...opts,groups:[]}),renderAlbumPage({...opts,images:[]}),renderDirPage({...opts,files:[]})]) {
    expect(page).toContain('lang="' + tag + '"');
    expect(page).toContain("&lt;Private &amp; 私人&gt;");
  }
});
