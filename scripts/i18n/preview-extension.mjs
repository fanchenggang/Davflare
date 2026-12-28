// Bundled only for the unpacked locale preview. Never request remote translations.
import { ids, locales, resolveLocale, sponsorPath } from "../../shared/i18n/resolve.mjs";
const data = import.meta.glob("../../shared/i18n/messages/bookmarks/*.json", { eager: true, import: "default" });
const messages = id => data["../../shared/i18n/messages/bookmarks/" + id + ".json"];
const $ = id => document.getElementById(id);
const key = "davflare.lang";
function previewLink(id) {
  return location.protocol === "chrome-extension:" ?
    chrome.runtime.getURL("sponsor/index.html?lang=" + id) : sponsorPath(id);
}

async function languageMenu(render) {
  const select = document.createElement("select");
  select.id = "locale";
  for (const id of ids) select.add(new Option(locales[id].name, id));
  const saved = await chrome.storage.local.get([key]);
  select.value = resolveLocale([new URLSearchParams(location.search).get("lang"), saved[key],
    navigator.language, ...navigator.languages], ids);
  const change = async () => {
    const id = select.value;
    document.documentElement.lang = locales[id].tag;
    select.setAttribute("aria-label", locales[id].name);
    const url = new URL(location.href);
    url.searchParams.set("lang", id);
    history.replaceState(history.state, "", url);
    render(id, messages(id));
    await chrome.storage.local.set({ [key]: id });
  };
  select.onchange = change;
  document.body.prepend(select);
  await change();
}

export async function popup(state, copy) {
  await languageMenu((id, text) => {
    state.lang = id;
    state.t = { ...copy.en, ...copy[id], ...text };
    for (const label of ["titleLabel", "folderLabel", "annotationsLabel", "tagsLabel", "noteLabel",
      "extrasLabel", "laterLabel", "undoSave", "removeSave", "edgeLabel"]) $(label).textContent = text[label];
    $("tagEntry").placeholder = text.tagEntry;
    $("saveNote").placeholder = text.saveNote;
    $("saveFolder").placeholder = text.folderPlaceholder;
    $("folderToggle").title = $("folderToggle").ariaLabel = text.folderPlaceholder;
    $("viewBtn").textContent = text.viewInLibrary;
    $("settingsBtn").textContent = text.settings;
    $("homeBtn").textContent = text.home;
    $("captureMode").textContent = text.save;
    const done = !$("undoSave").hidden;
    $("saveBtn").textContent = done ? text.saved : state.exists ? text.update : text.save;
    if (done || state.exists) $("saveStatus").textContent = done ? text.saved : text.exists;
    const sponsor = document.querySelector("[data-sponsor]");
    sponsor.textContent = text.sponsor;
    sponsor.onclick = () => { location.href = previewLink(id); };
  });
}

export function find(id) {
  location.href = "finder.html?lang=" + encodeURIComponent(id);
}

export async function finder() {
  const sponsor = document.createElement("a");
  sponsor.id = "sponsor";
  document.body.append(sponsor);
  const current = {};
  await languageMenu((id, text) => {
    Object.assign(current, text);
    $("term").placeholder = text.search;
    $("term").setAttribute("aria-label", text.search);
    $("library").textContent = text.library;
    sponsor.textContent = text.sponsor;
    sponsor.href = previewLink(id);
    $("term").oninput?.();
  });
  return current;
}
