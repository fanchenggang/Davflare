import { storageName, verifySponsor } from "./sponsorVerify.js";
import { sponsorLocale } from "./sponsorCopy.js";

const extension = location.protocol === "chrome-extension:";
export async function activeBadge() {
  try {
    const raw = extension
      ? (await chrome.storage.local.get(storageName))[storageName]
      : localStorage.getItem(storageName);
    return !!raw && (await verifySponsor(raw));
  } catch {
    return false;
  }
}
export async function saveBadge(key) {
  const value = key.trim();
  if (!(await verifySponsor(value))) return false;
  if (extension) await chrome.storage.local.set({ [storageName]: value });
  else {
    localStorage.setItem(storageName, value);
    window.dispatchEvent(new Event("davflare-sponsor"));
  }
  return true;
}
export async function removeBadge() {
  if (extension) await chrome.storage.local.remove(storageName);
  else {
    localStorage.removeItem(storageName);
    window.dispatchEvent(new Event("davflare-sponsor"));
  }
}
export function subscribeBadge(update) {
  if (extension) {
    const change = (items, area) => {
      if (area === "local" && storageName in items) update();
    };
    chrome.storage.onChanged.addListener(change);
    return () => chrome.storage.onChanged.removeListener(change);
  }
  window.addEventListener("storage", update);
  window.addEventListener("davflare-sponsor", update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener("davflare-sponsor", update);
  };
}
export function sponsorLink(language, center = false) {
  return (
    "https://davflare.com/sponsor/" +
    (center ? "center" : "") +
    "?lang=" +
    sponsorLocale(language)
  );
}
