// USD in ten-thousandths, so totals round only once. Rates checked 2026-12-31.
// https://developers.cloudflare.com/r2/pricing/
export const rates = {
  standard: [185, 45000, 3600, 0],
  legacy: [150, 45000, 3600, 0],
  ia: [100, 90000, 9000, 100],
};

// Monthly examples: GB-month, number of Class A and B operations, GB read.
export const scenarios = {
  drive: [100, 100000, 1000000, 20],
  notes: [5, 30000, 150000, 2],
  images: [50, 1200000, 15000000, 300],
};

const allowance = [10, 1e6, 1e7];

export function freeCapacity(storage, writes, reads, fileMB) {
  const usage = [storage, writes, reads];
  const remaining = allowance.map((limit, i) => Math.max(0, limit - usage[i]));
  // Decimal units, assuming constant storage throughout the month.
  const quotient = (allowance[0] * 1000 - storage * 1000) / fileMB;
  const files = Math.floor(quotient + Number.EPSILON * Math.abs(quotient));
  return { remaining, files: Math.max(0, files) };
}

export function estimate(plan, storage, writes, reads, retrieval = 0) {
  const free = plan === "ia" ? [0, 0, 0, 0] : [allowance[0], allowance[1] / 1e6, allowance[2] / 1e6, 0];
  const usage = [storage, writes / 1e6, reads / 1e6, plan === "ia" ? retrieval : 0];
  const units = usage.map((value, i) => Math.max(0, Math.ceil(value) - free[i]));
  const costs = units.map((n, i) => n * rates[plan][i]);
  return { units, costs, total: costs.reduce((a, b) => a + b, 0) };
}

// Both columns use Standard storage. Compare provider billing units, not raw
// bytes. The form stays within the first us-east-1 storage and transfer tiers.
// https://aws.amazon.com/s3/pricing/ · https://aws.amazon.com/ec2/pricing/on-demand/
export function compareStandard(storage, writes, reads, outbound, remaining) {
  // Use 10^-7 USD so that even an individual GET has an integer price.
  const r2 = plan => estimate(plan, storage, writes, reads).costs.map(cost => cost * 1000);
  const s3 = [storage * 230000, writes * 50, reads * 4, Math.max(0, outbound - remaining) * 900000];
  return [r2("legacy"), r2("standard"), s3].map(costs => [
    ...costs, costs.reduce((sum, cost) => sum + cost, 0),
  ]);
}

export function comparisonPrices(lang, values) {
  const usd = new Intl.NumberFormat(lang, { style: "currency", currency: "USD" });
  return compareStandard(...values).map(column => column.map(n => usd.format(n / 1e7)));
}

export function mountComparison(form) {
  const inputs = [...form.querySelectorAll("input")];
  const presets = [...form.querySelectorAll("[data-workload]")];
  const alert = form.querySelector("[role=alert]");
  const cells = [...form.querySelectorAll("td")];
  function update() {
    const values = inputs.map(input => {
      input.setAttribute("aria-invalid", String(!input.validity.valid));
      return input.valueAsNumber;
    });
    alert.hidden = inputs.every(input => input.validity.valid);
    const prices = alert.hidden ? comparisonPrices(form.ownerDocument.documentElement.lang, values) : null;
    cells.forEach((cell, i) => {
      cell.textContent = prices ? prices[i % 3][Math.floor(i / 3)] : "—";
    });
    for (const button of presets) {
      const match = scenarios[button.dataset.workload].every((value, i) => values[i] === value);
      button.setAttribute("aria-pressed", String(match));
    }
  }
  for (const button of presets) {
    button.addEventListener("click", () => {
      // A workload changes usage, never the account's remaining AWS allowance.
      scenarios[button.dataset.workload].forEach((value, i) => { inputs[i].value = String(value); });
      update();
    });
  }
  form.addEventListener("input", update);
  form.addEventListener("submit", event => event.preventDefault());
  form.addEventListener("reset", event => {
    event.preventDefault();
    for (const input of inputs) input.value = input.defaultValue;
    update();
  });
  update();
  form.querySelector("fieldset").hidden = false;
  form.querySelector("[type=reset]").hidden = false;
}

// Only accept the numeric fields we share. Never include query strings or account data.
function restoreEstimate(hash, plan, fields) {
  if (!hash.startsWith("#r2=") || hash.length > 160) return;
  const [tier, ...values] = hash.slice(4).split(",");
  if (!Object.hasOwn(rates, tier) || values.length !== fields.length) return;
  const valid = fields.every((input, i) => {
    const test = input.cloneNode();
    test.disabled = false;
    test.value = values[i];
    return test.validity.valid && Number.isFinite(test.valueAsNumber);
  });
  if (!valid) return;
  plan.value = tier;
  fields.forEach((input, i) => { input.value = values[i]; });
  return true;
}

export function mountCalculator(form, now = Date.now()) {
  const lang = form.ownerDocument.documentElement.lang;
  const dollars = new Intl.NumberFormat(lang, { style: "currency", currency: "USD" });
  const count = new Intl.NumberFormat(lang, { maximumFractionDigits: 6, roundingMode: "floor" });
  const money = value => dollars.format(value / 10000);
  const plan = form.querySelector("select");
  const inputs = [...form.querySelectorAll(".r2-fields input")];
  const capacity = form.querySelector("[data-capacity]");
  const size = capacity.querySelector("input");
  const copy = form.querySelector("[data-share]");
  const feedback = form.querySelector("[data-feedback]");
  const fallback = form.querySelector("[data-link]");
  const win = form.ownerDocument.defaultView;
  const fields = [...inputs, size];
  const rows = [...form.querySelectorAll("[data-charge]")];
  const total = form.querySelector("output");
  const error = form.querySelector("[role=alert]");
  const initial = now < Date.UTC(2027, 0, 1) ? "legacy" : "standard";
  plan.value = initial;
  restoreEstimate(win.location.hash, plan, fields);
  win.addEventListener("hashchange", () => {
    if (restoreEstimate(win.location.hash, plan, fields)) update();
  });
  let revision = 0;
  function update() {
    revision++;
    feedback.textContent = "";
    fallback.hidden = true;
    const ia = plan.value === "ia";
    capacity.hidden = size.disabled = ia;
    inputs[3].disabled = !ia;
    inputs[3].parentElement.hidden = rows[3].hidden = !ia;
    form.querySelector("[data-minimum]").hidden = !ia;
    let invalid = false;
    const values = inputs.map(input => {
      const bad = !input.disabled && !input.validity.valid;
      input.setAttribute("aria-invalid", String(bad));
      invalid ||= bad;
      return input.valueAsNumber;
    });
    error.hidden = !invalid;
    const result = invalid ? null : estimate(plan.value, ...values);
    const validSize = size.validity.valid;
    size.setAttribute("aria-invalid", String(!validSize));
    capacity.querySelector("[role=alert]").hidden = validSize;
    copy.disabled = invalid || !validSize;
    const free = freeCapacity(...values.slice(0, 3), size.valueAsNumber);
    capacity.querySelectorAll("[data-left]").forEach((cell, i) => {
      cell.textContent = invalid ? "—" : count.format(free.remaining[i]);
    });
    capacity.querySelector("[data-files]").textContent = copy.disabled ? "—" : count.format(free.files);
    for (const button of form.querySelectorAll("[data-preset]")) {
      const match = scenarios[button.dataset.preset].every((v, i) => inputs[i].disabled || v === values[i]);
      button.setAttribute("aria-pressed", String(match));
    }
    total.textContent = result ? money(result.total) : "—";
    rows.forEach((row, i) => {
      row.querySelector("span").textContent = result ? count.format(result.units[i]) : "—";
      row.querySelector("strong").textContent = result ? money(result.costs[i]) : "—";
    });
  }
  copy.addEventListener("click", async () => {
    const version = ++revision;
    const url = new URL(win.location.href);
    url.search = "";
    url.hash = "r2=" + [plan.value, ...fields.map(input =>
      input.disabled ? input.defaultValue : input.valueAsNumber)].join(",");
    feedback.textContent = "";
    fallback.hidden = true;
    try {
      await win.navigator.clipboard.writeText(url.href);
      if (version === revision) feedback.textContent = copy.dataset.copied;
    } catch {
      if (version !== revision) return;
      fallback.hidden = false;
      fallback.value = url.href;
      fallback.select();
      feedback.textContent = copy.dataset.manual;
    }
  });
  for (const button of form.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => {
      scenarios[button.dataset.preset].forEach((value, i) => { inputs[i].value = String(value); });
      update();
    });
  }
  form.addEventListener("input", update);
  form.addEventListener("submit", event => event.preventDefault());
  form.addEventListener("reset", event => {
    event.preventDefault();
    for (const input of inputs) input.value = input.defaultValue;
    size.value = size.defaultValue;
    plan.value = initial;
    update();
  });
  update();
  form.hidden = false;
}

if (typeof document !== "undefined") {
  const form = document.getElementById("r2-estimate");
  if (form) mountCalculator(form);
  const comparison = document.getElementById("r2-vs-s3");
  if (comparison) mountComparison(comparison);
}
