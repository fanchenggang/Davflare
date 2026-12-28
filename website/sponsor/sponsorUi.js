import {
  activeBadge,
  saveBadge,
  removeBadge,
  subscribeBadge,
  sponsorLink,
} from "./sponsorStore.js";


import { sponsorLocale, sponsorText } from "./sponsorCopy.js";
const locale = () => sponsorLocale(document.documentElement.lang || navigator.language);
let t = sponsorText(locale());
const buttons = document.querySelectorAll("[data-sponsor]");
const dialog = document.createElement("dialog");
dialog.className = "sponsor-dialog";
dialog.setAttribute("aria-labelledby", "sponsor-title");
dialog.innerHTML = `<div class="sp-box">
  <div class="sp-heading"><strong id="sponsor-title"></strong><button type="button" aria-label="" class="sp-close">×</button></div>
  <p><span data-sp="websiteIntro"></span></p>
  <p><span data-sp="websiteHelp"></span></p>
  <div class="sp-swatch"><b>✦ <span data-sp="duskPreview"></span></b> <span><span data-sp="appearance"></span></span></div>
  <div class="sp-links"><a href="${sponsorLink(locale())}" target="_blank" rel="noreferrer"><span data-sp="apply"></span> ↗</a>
  <a href="${sponsorLink(locale(), true)}" target="_blank" rel="noreferrer"><span data-sp="support"></span> ↗</a></div>
  <button class="sp-theme" type="button" hidden></button>
  <details class="sp-key"><summary><span data-sp="already"></span></summary>
  <textarea aria-label="Sponsor Key" placeholder="Sponsor Key · DFSP1.…" rows="3" spellcheck="false" autocomplete="off"></textarea></details>
  <div role="status"></div><button type="button" class="sp-submit"></button></div>`;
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
const themeButton=dialog.querySelector(".sp-theme");
function showTheme() {
  const pref="davflare.dusk";
  let dusk=false;
  try { dusk=active&&localStorage.getItem(pref)==="1" } catch {}
  document.documentElement.classList.toggle("sponsor-dusk",dusk);
  themeButton.hidden=!active;
  themeButton.textContent=dusk?t("restore"):t("colors");
  themeButton.setAttribute("aria-pressed",String(dusk));
  dialog.classList.toggle("has-badge",active);
  dialog.querySelector(".sp-key").hidden=active;
}
themeButton.onclick=()=>{
  try { localStorage.setItem("davflare.dusk",document.documentElement.classList.contains("sponsor-dusk")?"0":"1");showTheme(); }
  catch { statusLine.textContent=t("storage"); }
};
window.addEventListener("storage",e=>{if(e.key==="davflare.dusk")showTheme()});
let active = false;
async function update() {
  active = await activeBadge();
  const label = active ? t("button") + " ✓" : t("button");
  for (const b of buttons) {
    b.textContent = label;
    b.classList.toggle("is-sponsor", active);
  }
  dialog.querySelector("strong").textContent = active
    ? t("gratitude")
    : label;
  showTheme();
  field.hidden = active;
  action.textContent = active
    ? t("removeLocal")
    : t("activateOffline");
}
for (const button of buttons)
  button.addEventListener("click", (event) => {
    // Keep the registration link usable before hydration and for new-tab clicks.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !dialog.showModal) return;
    field.value = "";
    statusLine.textContent = "";
    dialog.showModal();
    event.preventDefault();
  });
dialog.querySelector(".sp-close").onclick = () => dialog.close();
dialog.addEventListener("close", () => {
  field.value = "";
  statusLine.textContent = "";
});
action.onclick = async () => {
  action.disabled = true;
  try {
    if (active) {
      if(!confirm(t("confirmLocal"))) return;
      await removeBadge();
    }
    else if (!(await saveBadge(field.value))) {
      statusLine.textContent = t("badKey");
      return;
    }
    field.value = "";
    statusLine.textContent = "";
    await update();
  } catch {
    statusLine.textContent = t("storageError");
  } finally {
    action.disabled = false;
  }
};
subscribeBadge(update);
void update();

// Display changes must not reconnect the drive or discard a partially entered key.
new MutationObserver(() => {
  const previous = t;
  translateDialog();
  if (statusLine.textContent) {
    for (const key of ["storage", "storageError", "badKey", "connection"])
      if (statusLine.textContent === previous(key)) statusLine.textContent = t(key);
  }
  void update();
}).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
