// One bundled classic script for extension pages, the embedded library, the service
// worker and the isolated world of the page panel. No network or page storage.
import { ids, resolveLocale, locales } from "../../shared/i18n/resolve.mjs";
export { ids, resolveLocale, locales };
const dictionaries = import.meta.glob("./extension-locales/*.json", {eager:true, import:"default"});
const messages = id => dictionaries["./extension-locales/" + id + ".json"];
const key = "davflare.lang";
const subscribers = new Set();
const browser = () => [navigator.language, ...(navigator.languages || [])];
const store = globalThis.chrome?.storage;
let preference = "";
let revision = 0;
let current = resolveLocale([globalThis.driveLibrary?.lang, ...browser()], ids);
export const language = () => current;
export const text = en => messages(current).extra[en] ?? en;
export const copy = (name, original) => original[current] ?? messages(current)[name] ?? original.en;

function apply(value) {
  revision++;
  preference = ids.includes(value) ? value : "";
  current = resolveLocale([preference, ...browser()], ids);
  for (const listener of subscribers) listener(current, preference);
}
export function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
export function setHostLocale(id) {
  if (globalThis.driveLibrary && ids.includes(id)) apply(id);
}
export async function setPreference(value) {
  if (globalThis.driveLibrary || (value !== "" && !ids.includes(value))) return;
  await store.local.set({ [key]: value });
  if (preference !== value) apply(value);
}
async function initialize() {
  if (globalThis.driveLibrary || !store?.local?.get) return;
  store.onChanged?.addListener((changes, area) => {
    if (area === "local" && changes[key]) apply(changes[key].newValue);
  });
  try {
    const data = await store.local.get([key]);
    if (!revision && data?.[key]) apply(data[key]);
  } catch {
    // The current browser language remains usable without storage.
  }
}
export const ready = initialize();

export function menu(select, label) {
  if (!select || globalThis.driveLibrary) return;
  select.add(new Option("", ""));
  for (const id of ids) select.add(new Option(locales[id].name, id));
  const refresh = () => {
    select.value = preference;
    select.options[0].text = text("Follow browser");
    select.ariaLabel = text("Language");
    if (label) label.textContent = text("Language");
  };
  refresh();
  subscribe(refresh);
  select.onchange = () => setPreference(select.value).catch(refresh);
}
