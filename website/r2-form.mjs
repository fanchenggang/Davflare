export function calculator(t) {
  const fields = [
    ["storage", "GB-month", 100],
    ["writes", "PUT / LIST", 100000],
    ["reads", "GET / HEAD", 1000000],
    ["retrieval", "GB", 0],
  ];
  return `<form id="r2-estimate" hidden autocomplete="off" aria-label="${t("estimate")}">
    <div class="r2-head"><span>${t("estimate")} · USD</span><output aria-live="polite"></output></div>
    <div class="r2-body">
      <label>${t("plan")} · USD / GB-month
        <select>
          <option value="legacy">${t("standard")} · $0.015</option>
          <option value="standard">${t("standard")} · $0.0185</option>
          <option value="ia">${t("ia")} · $0.01</option>
        </select>
      </label>
      <p class="r2-note">${t("rateDates")} <a href="https://developers.cloudflare.com/r2/pricing/">${t("source")} ↗</a></p>
      <p data-minimum class="r2-note">${t("minimum")}</p>
      <div class="r2-fields">${fields.map(([key, unit, value], i) => `
        <label>${t(key)} <span>· ${unit}</span>
          <input type="number" min="0" max="1000000000000" required
            step="${i === 1 || i === 2 ? "1" : "any"}" value="${value}">
        </label>`).join("")}
      </div>
      <p role="alert" hidden>${t("invalid")}</p>
      <div class="r2-bill">
        <div><b>${t("charged")}</b><b>${t("units")}</b><b>USD</b></div>
        ${fields.map(([key, unit], i) => `<div data-charge>
          <div>${t(key)} <small>${i === 1 || i === 2 ? t("million") : unit}</small></div><span></span><strong></strong>
        </div>`).join("")}
      </div>
      <div class="r2-tail"><span>${t("scope")}</span><button type="reset">${t("reset")}</button></div>
    </div>
  </form>`;
}
