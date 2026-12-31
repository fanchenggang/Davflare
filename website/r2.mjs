// USD in ten-thousandths, so totals round only once. Rates checked 2026-12-30.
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

export function estimate(plan, storage, writes, reads, retrieval = 0) {
  const free = plan === "ia" ? [0, 0, 0, 0] : [10, 1, 10, 0];
  const usage = [storage, writes / 1e6, reads / 1e6, plan === "ia" ? retrieval : 0];
  const units = usage.map((value, i) => Math.max(0, Math.ceil(value) - free[i]));
  const costs = units.map((n, i) => n * rates[plan][i]);
  return { units, costs, total: costs.reduce((a, b) => a + b, 0) };
}

export function mountCalculator(form, now = Date.now()) {
  const lang = form.ownerDocument.documentElement.lang;
  const dollars = new Intl.NumberFormat(lang, { style: "currency", currency: "USD" });
  const count = new Intl.NumberFormat(lang);
  const money = value => dollars.format(value / 10000);
  const plan = form.querySelector("select");
  const inputs = [...form.querySelectorAll("input")];
  const rows = [...form.querySelectorAll("[data-charge]")];
  const total = form.querySelector("output");
  const error = form.querySelector("[role=alert]");
  const initial = now < Date.UTC(2027, 0, 1) ? "legacy" : "standard";
  plan.value = initial;
  function update() {
    const ia = plan.value === "ia";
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
    plan.value = initial;
    update();
  });
  update();
  form.hidden = false;
}

if (typeof document !== "undefined") {
  const form = document.getElementById("r2-estimate");
  if (form) mountCalculator(form);
}
