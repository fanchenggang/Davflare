import manifest from "./locales.json" with { type: "json" };

export const { locales, released } = manifest;
export const ids = Object.keys(locales);

// Do not maximize tags: bare zh must keep its historical Simplified Chinese meaning.
export function matchLocale(input) {
  if (typeof input !== "string") return;
  let locale;
  try {
    locale = new Intl.Locale(input.trim().replaceAll("_", "-"));
  } catch {
    return;
  }
  const { language, script, region } = locale;
  if (language === "zh") {
    if (script === "Hant") return "zh-TW";
    if (script === "Hans") return "zh";
    return ["TW", "HK", "MO"].includes(region) ? "zh-TW" : "zh";
  }
  return Object.hasOwn(locales, language) ? language : undefined;
}

// Production callers use the release list. Full catalog selection is explicit.
export function resolveLocale(preferences, available = released) {
  for (const input of preferences) {
    const id = matchLocale(input);
    if (id && available.includes(id)) return id;
    if (id === "zh-TW" && available.includes("zh")) return "zh";
  }
  return "en";
}

export function requestLocale(header, available = released) {
  const preferences = (header || "").split(",").flatMap(part => {
    const match = /^\s*([\w-]+)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/i.exec(part);
    if (!match) return [];
    const weight = Number(match[2] ?? 1);
    return weight ? [{ tag: match[1], weight }] : [];
  });
  preferences.sort((a, b) => b.weight - a.weight);
  return resolveLocale(preferences.map(item => item.tag), available);
}

export function sitePath(id, suffix = "") {
  return locales[id].prefix + suffix.replace(/^\/+/, "");
}

export function sponsorPath(id, center = false) {
  return "/sponsor/" + (center ? "center" : "") + "?lang=" + encodeURIComponent(id);
}
