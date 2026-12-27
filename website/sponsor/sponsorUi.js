import {
  activeBadge,
  saveBadge,
  removeBadge,
  subscribeBadge,
  sponsorLink,
} from "./sponsorStore.js";

const extension = location.protocol === "chrome-extension:";
const zh = (
  extension ? navigator.language : document.documentElement.lang
).startsWith("zh");
const t = (cn, en) => (zh ? cn : en);
const buttons = document.querySelectorAll("[data-sponsor]");
const dialog = document.createElement("dialog");
dialog.className = "sponsor-dialog";
dialog.setAttribute("aria-labelledby", "sponsor-title");
dialog.innerHTML = `<div class="sp-box">
  <div class="sp-heading"><strong id="sponsor-title"></strong><button type="button" aria-label="${t("关闭", "Close")}" class="sp-close">×</button></div>
  <p>${t("全部功能永久免费。选择金额和渠道，填写邮箱提交申请。作者会邮件发送收款信息，核实到账后发送永久 Sponsor Key。你可以在此离线激活徽章。", "All features stay free. Choose an amount and transfer method, then enter your email for instructions. Once your transfer is confirmed, the author will email a permanent Sponsor Key. Activate it offline here.")}</p>
  <p>${t("帮助维护文件同步、书签与备份恢复。","Support file sync, bookmarks and recovery.")}</p>
  <div class="sp-swatch"><b>✦ ${t("暮光配色预览","Dusk preview")}</b> <span>${t("赞助专属外观","Sponsor appearance")}</span></div>
  <div class="sp-links"><a href="${sponsorLink(zh)}" target="_blank" rel="noreferrer">${t("申请赞助", "Sponsor the author")} ↗</a>
  <a href="${sponsorLink(zh, true)}" target="_blank" rel="noreferrer">${t("赞助者服务", "Sponsor support")} ↗</a></div>
  <button class="sp-theme" type="button" hidden></button>
  <details class="sp-key"><summary>${t("已有 Sponsor Key？","Already have a Sponsor Key?")}</summary>
  <textarea aria-label="Sponsor Key" placeholder="Sponsor Key · DFSP1.…" rows="3" spellcheck="false" autocomplete="off"></textarea></details>
  <div role="status"></div><button type="button" class="sp-submit"></button></div>`;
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
  themeButton.textContent=dusk?t("恢复默认配色","Restore default colors"):t("✦ 使用暮光纪念配色","✦ Use Dusk colors");
  themeButton.setAttribute("aria-pressed",String(dusk));
  dialog.classList.toggle("has-badge",active);
  dialog.querySelector(".sp-key").hidden=active;
}
themeButton.onclick=()=>{
  try { localStorage.setItem("davflare.dusk",document.documentElement.classList.contains("sponsor-dusk")?"0":"1");showTheme(); }
  catch { statusLine.textContent=t("本地存储不可用","Local storage unavailable"); }
};
window.addEventListener("storage",e=>{if(e.key==="davflare.dusk")showTheme()});
let active = false;
async function update() {
  active = await activeBadge();
  const label = active ? "❤️ Sponsor ✓" : t("❤️ 赞助作者", "❤️ Sponsor");
  for (const b of buttons) {
    b.textContent = label;
    b.classList.toggle("is-sponsor", active);
  }
  dialog.querySelector("strong").textContent = active
    ? t("❤️ 感谢赞助", "❤️ Thank you")
    : label;
  showTheme();
  field.hidden = active;
  action.textContent = active
    ? t("移除本地徽章", "Remove local badge")
    : t("离线激活", "Activate offline");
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
      if(!confirm(t("从本机移除赞助徽章？","Remove the sponsor badge from this device?"))) return;
      await removeBadge();
    }
    else if (!(await saveBadge(field.value))) {
      statusLine.textContent = t(
        "密钥无效或当前浏览器不支持验证。",
        "Invalid key or unsupported browser.",
      );
      return;
    }
    field.value = "";
    statusLine.textContent = "";
    await update();
  } catch {
    statusLine.textContent = t(
      "本地存储不可用。",
      "Local storage unavailable.",
    );
  } finally {
    action.disabled = false;
  }
};
subscribeBadge(update);
void update();
