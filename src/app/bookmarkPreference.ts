import { useSyncExternalStore } from "react";
const event = "davflare-bookmark-visibility";
const key = "davflare.webBookmarks";
function subscribe(render: () => void) {
  window.addEventListener(event, render);
  window.addEventListener("storage", render);
  return () => {
    window.removeEventListener(event, render);
    window.removeEventListener("storage", render);
  };
}
export const useBookmarkVisibility = () =>
  useSyncExternalStore(subscribe, () => localStorage.getItem(key) !== "hidden");
export function setBookmarkVisibility(visible: boolean) {
  localStorage.setItem(key, visible ? "visible" : "hidden");
  window.dispatchEvent(new Event(event));
}

export const libraryPathKey = (user: string) => "davflare.library.path." + user;
export const libraryPath = (user: string) =>
  localStorage.getItem(libraryPathKey(user)) || "bookmarks";
