import { estimate, scenarios, rates } from "./r2.mjs";

const tiers = ["legacy", "standard", "ia"];
const rate = tier => "$" + rates[tier][0] / 10000;

export function examples(t, lang) {
  const price = new Intl.NumberFormat(lang, { style: "currency", currency: "USD" });
  return `<section class="r2-examples" id="cost-examples">
    <h2>${t("comparison")}</h2>
    <p>${t("assumptions")}</p>
    <table>
      <thead><tr><th scope="col">GB</th>
        ${tiers.map(tier => `<th scope="col">${t(tier === "ia" ? "ia" : "standard")}<small>${rate(tier)}</small></th>`).join("")}
      </tr></thead>
      <tbody>${[10, 50, 100, 500, 1000].map(gb => `<tr><th scope="row">${gb === 1000 ? "1 TB" : gb}</th>
        ${tiers.map(tier => `<td>${price.format(estimate(tier, gb, 100000, 1000000, 0).total / 10000)}</td>`).join("")}
      </tr>`).join("")}</tbody>
    </table>
    <p>${t("overage")}</p>
    <p>${t("tradeoff")}</p>
  </section>`;
}

export function calculator(t) {
  const fields = [
    ["storage", "GB-month"],
    ["writes", "PUT / LIST"],
    ["reads", "GET / HEAD"],
    ["retrieval", "GB"],
  ];
  return `<form id="r2-estimate" hidden autocomplete="off" aria-label="${t("estimate")}">
    <div class="r2-head"><span>${t("estimate")} · USD</span><output aria-live="polite"></output></div>
    <div class="r2-body">
      <div class="r2-presets" role="group" aria-label="${t("presets")}">
        <span>${t("presets")}</span>
        ${Object.keys(scenarios).map(key => `<button type="button" data-preset="${key}">${t(key)}</button>`).join("")}
      </div>
      <label>${t("plan")} · USD / GB-month
        <select>
          ${tiers.map(tier => `<option value="${tier}">${t(tier === "ia" ? "ia" : "standard")} · ${rate(tier)}</option>`).join("")}
        </select>
      </label>
      <p class="r2-note">${t("rateDates")} <a href="https://developers.cloudflare.com/r2/pricing/">${t("source")} ↗</a></p>
      <p data-minimum class="r2-note">${t("minimum")}</p>
      <div class="r2-fields">${fields.map(([key, unit], i) => `
        <label>${t(key)} <span>· ${unit}</span>
          <input type="number" min="0" max="1000000000000" required
            step="${i === 1 || i === 2 ? "1" : "any"}" value="${scenarios.drive[i]}">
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
