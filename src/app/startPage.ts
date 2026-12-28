export type StartPage = "home" | "files" | "bookmarks";
export function startPageKey(instance: string, user: string) {
  return "davflare.start:" + JSON.stringify([instance, user]);
}
export function loadStartPage(key: string): StartPage {
  try {
    const page = localStorage.getItem(key);
    if (page === "files" || page === "bookmarks") return page;
  } catch {
    /* Browsers may block persistent storage. */
  }
  return "home";
}
export function directEntry(url: URL) {
  return !url.hash && !url.searchParams.has("p");
}
