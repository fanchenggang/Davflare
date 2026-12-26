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
  <p>${t("全部功能永久免费。赞助页正在内测，暂不收款。受邀用户可在本机验证测试徽章。", "All features stay free. Payments are closed during the preview. Invited testers can verify a demo badge on this device.")}</p>
  <div class="sp-links"><a href="${sponsorLink(zh)}" target="_blank" rel="noreferrer">${t("预览赞助页", "Preview sponsorship")} ↗</a>
  <a href="${sponsorLink(zh, true)}" target="_blank" rel="noreferrer">${t("赞助者中心", "Sponsor center")} ↗</a></div>
  <textarea aria-label="Sponsor Key" placeholder="Sponsor Key · DFSP1.…" rows="3" spellcheck="false" autocomplete="off"></textarea>
  <div role="status"></div><button type="button" class="sp-submit"></button></div>`;
document.body.append(dialog);
const field = dialog.querySelector("textarea"),
  action = dialog.querySelector(".sp-submit"),
  statusLine = dialog.querySelector("[role=status]");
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
  field.hidden = active;
  action.textContent = active
    ? t("移除本地徽章", "Remove local badge")
    : t("离线激活", "Activate offline");
}
for (const button of buttons)
  button.addEventListener("click", () => {
    field.value = "";
    statusLine.textContent = "";
    dialog.showModal();
  });
dialog.querySelector(".sp-close").onclick = () => dialog.close();
dialog.addEventListener("close", () => {
  field.value = "";
  statusLine.textContent = "";
});
action.onclick = async () => {
  action.disabled = true;
  try {
    if (active) await removeBadge();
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
