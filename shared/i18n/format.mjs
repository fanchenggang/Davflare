import { locales } from "./resolve.mjs";

export function interpolate(text, params) {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (token, key) =>
    Object.hasOwn(params, key) && params[key] !== undefined ? String(params[key]) : token);
}

export const formatNumber = (id, value, options) =>
  new Intl.NumberFormat(locales[id].tag, options).format(value);

export const formatMoney = (id, value, currency) =>
  formatNumber(id, value, { style: "currency", currency });

export const formatDate = (id, value, options) =>
  new Intl.DateTimeFormat(locales[id].tag, options).format(value);

// Plural selection follows the language of the message, including English fallback.
export function translateMessage(catalog, id, key, params) {
  const language = Object.hasOwn(catalog[id] ?? {}, key) ? id : "en";
  const domain = catalog[language];
  if (!domain || !Object.hasOwn(domain, key)) return key;
  const message = domain[key];
  if (typeof message === "string") return interpolate(message, params);
  const count = params?.count;
  const category = new Intl.PluralRules(locales[language].tag).select(count);
  return interpolate(message[category] ?? message.other,
    typeof count === "number" ? { ...params, count: formatNumber(language, count) } : params);
}
