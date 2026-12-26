import { instanceBadge } from "./sponsorInstance.js";
import { activeBadge, saveBadge, removeBadge, subscribeBadge, sponsorLink } from "./sponsorStore.js";

const extension = location.protocol === "chrome-extension:";
const zh = (extension ? navigator.language : document.documentElement.lang).startsWith("zh");
const t = (cn, en) => (zh ? cn : en);
const buttons = document.querySelectorAll("[data-sponsor]");
const dialog = document.createElement("dialog");
dialog.className = "sponsor-dialog";
dialog.setAttribute("aria-labelledby", "sponsor-title");
dialog.innerHTML = `<div class="sp-box">
  <div class="sp-heading"><strong id="sponsor-title"></strong><button type="button" aria-label="${t("关闭", "Close")}" class="sp-close">×</button></div>
  <p>${t("全部功能永久免费。选择金额和渠道，填写邮箱提交申请。作者会邮件发送收款信息，核实到账后发送永久 Sponsor Key。", "All features stay free. Choose an amount and transfer method, then enter your email for instructions. Once your transfer is confirmed, the author will email a permanent Sponsor Key.")}</p>
  <div class="sp-links"><a href="${sponsorLink(zh)}" target="_blank" rel="noreferrer">${t("申请赞助", "Sponsor the author")} ↗</a>
  <a href="${sponsorLink(zh, true)}" target="_blank" rel="noreferrer">${t("赞助者服务", "Sponsor support")} ↗</a></div>
  <p class="sp-scope"></p>
  <textarea aria-label="Sponsor Key" placeholder="Sponsor Key · DFSP1.…" rows="3" spellcheck="false" autocomplete="off"></textarea>
  <div role="status"></div><button type="button" class="sp-submit"></button></div>`;
document.body.append(dialog);
const field = dialog.querySelector("textarea"),
  action = dialog.querySelector(".sp-submit"),
  statusLine = dialog.querySelector("[role=status]");
const scope = dialog.querySelector(".sp-scope");
let active = false;
let offline = false;
let client;
let driveOrigin = "";
let unsubscribe;
let generation = 0;

function render(state) {
  if (active !== state.active) field.value = "";
  active = state.active;
  offline = state.offline;
  const label = active ? "❤️ Sponsor ✓" : t("❤️ 赞助作者", "❤️ Sponsor");
  for (const b of buttons) {
    b.textContent = label;
    b.classList.toggle("is-sponsor", active);
  }
  dialog.querySelector("strong").textContent = active ? t("❤️ 感谢赞助", "❤️ Thank you") : label;
  field.hidden = active;
  field.disabled = offline;
  scope.textContent = offline
    ? t(
        "暂时无法同步，仅显示缓存。请检查登录、网盘版本和站点权限。",
        "Sync unavailable. Showing cached status. Check sign-in, drive version and site access.",
      )
    : client
      ? t(
          "仅在信任的网盘激活。密钥将保存在 " + driveOrigin + "，所有连接的客户端共享徽章。",
          "Activate only on a trusted drive. " +
            driveOrigin +
            " will store the key and share the badge with all connected clients.",
        )
      : t("徽章仅保存在当前浏览器。", "This badge stays in this browser.");
  action.textContent = offline
    ? t("重试同步", "Retry sync")
    : client
      ? active
        ? t("移除网盘徽章", "Remove drive badge")
        : t("激活网盘徽章", "Activate drive badge")
      : active
        ? t("移除本地徽章", "Remove local badge")
        : t("离线激活", "Activate offline");
}

// Resolve the destination again on account changes. Never submit a draft typed
// for the previous drive to a new origin, or fall back to storing it locally.
async function connect() {
  const current = ++generation;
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
          t("从所有连接此网盘的客户端移除徽章？", "Remove the badge for all clients on this drive?"),
        )
      )
        return;
      await client.change(active ? null : field.value);
    } else if (active) await removeBadge();
    else if (!(await saveBadge(field.value))) throw Error("400");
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
        ? t("密钥无效或当前浏览器不支持验证。", "Invalid key or unsupported browser.")
        : client
          ? t(
              "网盘未能保存更改，请检查连接和登录状态。",
              "Could not save changes. Check your connection and sign-in.",
            )
          : t("本地存储不可用。", "Local storage unavailable.");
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
