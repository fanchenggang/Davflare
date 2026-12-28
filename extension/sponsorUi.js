import { instanceBadge } from "./sponsorInstance.js";
import { activeBadge, saveBadge, removeBadge, subscribeBadge, sponsorLink } from "./sponsorStore.js";

const extension = location.protocol === "chrome-extension:";
import { sponsorLocale, sponsorText } from "./sponsorCopy.js";
const locale = () => sponsorLocale(document.documentElement.lang || navigator.language);
let t = sponsorText(locale());
const buttons = document.querySelectorAll("[data-sponsor]");
const dialog = document.createElement("dialog");
dialog.className = "sponsor-dialog";
dialog.setAttribute("aria-labelledby", "sponsor-title");
dialog.innerHTML = `<div class="sp-box">
  <span class="sp-medal" aria-hidden="true" hidden></span>
  <span class="sp-rank" hidden><span data-sp="sponsor"></span></span>
  <div class="sp-heading"><strong class="sp-title" id="sponsor-title"></strong><button type="button" aria-label="" class="sp-close">×</button></div>
  <p class="sp-intro"><span data-sp="intro"></span></p>
  <p class="sp-message" hidden><span data-sp="thankYou"></span></p>
  <div class="sp-swatch"><b>✦ <span data-sp="duskPreview"></span></b> <span><span data-sp="appearance"></span></span></div>
  <div class="sp-links"><a class="sp-apply" href="${sponsorLink(locale())}" target="_blank" rel="noreferrer"><span data-sp="apply"></span> ↗</a>
  <a class="sp-support" href="${sponsorLink(locale(), true)}" target="_blank" rel="noreferrer"><span data-sp="support"></span> <span aria-hidden="true">↗</span></a></div>
  <p class="sp-scope"></p>
  <button class="sp-theme" type="button" hidden></button>
  <details class="sp-key"><summary><span data-sp="already"></span></summary>
  <textarea aria-label="Sponsor Key" placeholder="Sponsor Key · DFSP1.…" rows="3" spellcheck="false" autocomplete="off"></textarea></details>
  <div role="status"></div>
  <div class="sp-footer"><div class="sp-scope sp-details" hidden><span class="sp-state"></span><span class="sp-origin"></span><span class="sp-cached" hidden><span data-sp="cached"></span></span></div>
    <button type="button" class="sp-submit"></button>
  </div></div>`;
function translateDialog() {
  const id = locale();
  t = sponsorText(id);
  for (const item of dialog.querySelectorAll("[data-sp]")) item.textContent = t(item.dataset.sp);
  dialog.querySelector(".sp-close").setAttribute("aria-label", t("close"));
  const [apply, support] = dialog.querySelectorAll(".sp-links a");
  apply.href = sponsorLink(id);
  support.href = sponsorLink(id, true);
}
translateDialog();
document.body.append(dialog);
const field = dialog.querySelector("textarea"),
  action = dialog.querySelector(".sp-submit"),
  statusLine = dialog.querySelector("[role=status]");
const scope = dialog.querySelector(".sp-scope");
const themeButton = dialog.querySelector(".sp-theme");
const duskKey = () => "davflare.dusk" + (driveOrigin ? ":" + driveOrigin : "");
function showTheme() {
  const pref = duskKey();
  let dusk = false;
  try {
    dusk = active && localStorage.getItem(pref) === "1";
  } catch {}
  document.documentElement.classList.toggle("sponsor-dusk", dusk);
  themeButton.hidden = !active;
  themeButton.textContent = dusk
    ? t("restore")
    : t("colors");
  themeButton.setAttribute("aria-pressed", String(dusk));
  dialog.classList.toggle("has-badge", active);
  dialog.querySelector(".sp-key").hidden = active;
}
themeButton.onclick = () => {
  try {
    localStorage.setItem(
      duskKey(),
      document.documentElement.classList.contains("sponsor-dusk") ? "0" : "1",
    );
    showTheme();
  } catch {
    statusLine.textContent = t("storage");
  }
};
window.addEventListener("storage", (e) => {
  if (e.key === duskKey()) showTheme();
});
let active = false;
let offline = false;
let client;
let driveOrigin = "";
let unsubscribe;
let generation = 0;

function render(state) {
  if (active !== state.active) {
    field.value = "";
    statusLine.textContent = "";
  }
  active = state.active;
  offline = state.offline;
  const label = active ? t("button") + " ✓" : t("button");
  for (const b of buttons) {
    b.textContent = label;
    b.classList.toggle("is-sponsor", active);
  }
  const box = dialog.firstElementChild;
  box.className = active ? "sp-thanks" : "sp-box";
  box.querySelector(".sp-title").textContent = active
    ? t("thanks")
    : label;
  for (const item of box.querySelectorAll(".sp-medal,.sp-rank,.sp-message,.sp-details"))
    item.hidden = !active;
  for (const item of box.querySelectorAll(".sp-intro,.sp-apply")) item.hidden = active;
  const stateLabel = box.querySelector(".sp-state");
  stateLabel.hidden = offline;
  stateLabel.textContent = client
    ? t("driveActive")
    : t("localActive");
  const origin = box.querySelector(".sp-origin");
  origin.hidden = !client || offline;
  origin.textContent = client ? new URL(driveOrigin).host : "";
  origin.title = driveOrigin;
  action.classList.toggle("retry", offline);
  box.querySelector(".sp-cached").hidden = !offline;
  scope.hidden = active;
  showTheme();
  field.hidden = active;
  field.disabled = offline;
  if (!active)
    scope.textContent = offline
      ? t("cannotSync")
      : client
        ? t("trusted").replace("{origin}",driveOrigin)
        : t("localScope");
  action.textContent = offline
    ? t("retry")
    : client
      ? active
        ? t("removeDrive")
        : t("activateDrive")
      : active
        ? t("removeLocal")
        : t("activateOffline");
}

// Resolve the destination again on account changes. Never submit a draft typed
// for the previous drive to a new origin, or fall back to storing it locally.
async function connect() {
  const current = ++generation;
  driveOrigin = "";
  client?.stop();
  client = undefined;
  unsubscribe?.();
  unsubscribe = undefined;
  field.value = "";
  statusLine.textContent = "";
  action.disabled = true;
  field.disabled = true;
  const ready = (state) => {
    if (current !== generation) return;
    render(state);
    action.disabled = false;
  };
  try {
    const base = extension ? (await librarySettings()).instanceUrl : "";
    if (current !== generation) return;
    if (!base || base === "local:" || base.startsWith("webdav+")) {
      const update = async () => ready({ active: await activeBadge(), offline: false });
      unsubscribe = subscribeBadge(update);
      await update();
      return;
    }
    driveOrigin = new URL(base).origin;
    const pattern = driveOrigin + "/*";
    if (!(await chrome.permissions.contains({ origins: [pattern] }))) throw Error();
    const { davUsername, davPassword } = await libraryCredentials(base);
    if (current !== generation) return;
    if (!davUsername || !davPassword) throw Error();
    const bytes = new TextEncoder().encode(davUsername + ":" + davPassword);
    client = instanceBadge(base, "Basic " + btoa(String.fromCharCode(...bytes)), ready);
  } catch {
    ready({ active: false, offline: true });
  }
}

for (const button of buttons)
  button.addEventListener("click", () => {
    field.value = "";
    statusLine.textContent = "";
    dialog.showModal();
    void client?.refresh();
  });
dialog.querySelector(".sp-close").onclick = () => dialog.close();
dialog.addEventListener("close", () => {
  field.value = "";
  statusLine.textContent = "";
});
action.onclick = async () => {
  if (offline) return connect();
  const current = generation;
  action.disabled = true;
  try {
    if (client) {
      if (
        active &&
        !confirm(
          t("confirmDrive"),
        )
      )
        return;
      await client.change(active ? null : field.value);
    } else if (active) {
      if (!confirm(t("confirmLocal"))) return;
      await removeBadge();
    } else if (!(await saveBadge(field.value))) throw Error("400");
    if (current !== generation) return;
    field.value = "";
    statusLine.textContent = "";
    if (!client) {
      const next = await activeBadge();
      if (current === generation) render({ active: next, offline: false });
    }
  } catch (error) {
    if (current !== generation) return;
    statusLine.textContent =
      error.message === "400"
        ? t("badKey")
        : client
          ? t("connection")
          : t("storageError");
  } finally {
    if (current === generation) action.disabled = false;
  }
};
if (extension) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      (area === "sync" && changes.instanceUrl) ||
      (area === "local" && (changes.driveAccount || changes.localTrial))
    )
      void connect();
  });
}
void connect();

// Display changes must not reconnect the drive or discard a partially entered key.
new MutationObserver(() => {
  const previous = t;
  translateDialog();
  if (statusLine.textContent) {
    for (const key of ["storage", "storageError", "badKey", "connection"])
      if (statusLine.textContent === previous(key)) statusLine.textContent = t(key);
  }
  render({ active, offline });
}).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
