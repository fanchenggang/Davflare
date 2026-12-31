import { estimate, scenarios, rates, comparisonPrices } from "./r2.mjs";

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
    <h2 id="workloads">${t("bills")}</h2>
    <p>${t("billHint")}</p>
    <table class="workloads">
      <thead><tr><th scope="col">${t("usage")}</th>
        ${tiers.slice(0, 2).map(tier => `<th scope="col">R2<small>${rate(tier)}</small></th>`).join("")}
      </tr></thead>
      <tbody>${Object.entries(scenarios).map(([name, usage]) => `<tr>
        <th scope="row">${t(name)}<small>${usage[0]} GB · ${usage.slice(1, 3).map(n => n.toLocaleString(lang)).join(" / ")}</small></th>
        ${tiers.slice(0, 2).map(tier => `<td>${price.format(estimate(tier, ...usage).total / 10000)}</td>`).join("")}
      </tr>`).join("")}</tbody>
    </table>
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
      <p class="r2-note">${t("rateDates")} ${t("oneRate")} <a href="https://developers.cloudflare.com/r2/pricing/">${t("source")} ↗</a></p>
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
      <section data-capacity>
        <strong>${t("unused")}</strong>
        <dl>${["storage", "writes", "reads"].map((key, i) => `<div>
          <dt>${t(key)}${i === 0 ? " · GB-month" : ""}</dt><dd data-left></dd>
        </div>`).join("")}</dl>
        <div class="file-count">
          <label>${t("fileSize")} · MB<input type="number" min="0.001" max="1000000" required step="any" value="2"></label>
          <div>${t("moreFiles")}<strong data-files aria-live="polite"></strong></div>
        </div>
        <p role="alert" hidden>${t("sizeError")}</p>
        <small>${t("fileHint")}</small>
      </section>
      <p class="r2-note">${t("scope")}</p>
      <div class="r2-tail">
        <button type="button" data-share data-copied="${t("copied")}" data-manual="${t("manual")}">${t("share")}</button>
        <button type="reset">${t("reset")}</button>
      </div>
      <div role="status" data-feedback></div>
      <input data-link type="text" hidden readonly aria-label="${t("share")}">
    </div>
  </form>`;
}

export function comparison(t, lang) {
  const initial = [...scenarios.drive, 100];
  const prices = comparisonPrices(lang, initial);
  const fields = [
    ["storage", "GB-month", 10000],
    ["writes", "PUT / LIST", 1e12],
    ["reads", "GET / HEAD", 1e12],
    ["outbound", "GB", 10000],
    ["remaining", "GB", 100],
  ];
  const labels = [t("storage"), "PUT/LIST", "GET/HEAD", t("outbound")];
  const row = (label, i) => `<tr><th scope="row">${label}</th>
    ${prices.map(column => `<td>${column[i]}</td>`).join("")}</tr>`;
  return `<form id="r2-vs-s3" autocomplete="off" aria-label="${t("compare")}">
    <div class="r2-head">${t("compare")}<button type="reset" hidden>${t("reset")}</button></div>
    <div class="r2-body">
      <fieldset hidden>
        <legend>${t("presets")}</legend>
        <div class="r2-presets">
          ${Object.keys(scenarios).map(key => `<button type="button" data-workload="${key}">${t(key)}</button>`).join("")}
        </div>
        <div class="r2-fields">
          ${fields.map(([key, unit, max], i) => `<label>${t(key)} <span>· ${unit}</span>
            <input type="number" name="${key}" min="0" max="${max}" required
              step="${i === 1 || i === 2 ? "1" : "any"}" value="${initial[i]}">
          </label>`).join("")}
        </div>
        <p role="alert" hidden>${t("bounds")}</p>
      </fieldset>
      <table>
        <thead><tr><th scope="col">USD</th>
          <th scope="col">R2<small>${rate("legacy")}</small></th>
          <th scope="col">R2<small>${rate("standard")}</small></th>
          <th scope="col">S3<small>$0.023</small></th>
        </tr></thead>
        <tbody>${labels.map(row).join("")}</tbody>
        <tfoot aria-live="polite" aria-atomic="true">${row(t("estimate"), 4)}</tfoot>
      </table>
      <p class="r2-note">${t("region")}</p>
      <p class="r2-note">R2 · ${t("rateDates")}</p>
    </div>
  </form>`;
}
