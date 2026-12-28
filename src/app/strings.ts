import React from "react";

import dictionaryEntries from "./stringsDictionary";
import { ids, locales, resolveLocale, type LocaleId, released } from "../../shared/i18n/resolve.mjs";
import { interpolate, translateMessage } from "../../shared/i18n/format.mjs";

export type Lang = "zh" | "en";

export const APP_NAME = "Davflare";

export const preview = import.meta.env.MODE === "i18n";
export const embeddedDrive = !!import.meta.env.VITE_EXTENSION_BUILD;
export const seven = preview || released.length > 2 || embeddedDrive;
type Messages = Record<string, string | Record<string, string>>;

// Web loads a locale on demand. The extension build inlines dynamic imports for offline use.
const loaders = import.meta.glob<Messages>("../../shared/i18n/messages/{workspace,drive,publishing,common,setup}/{zh-TW,ja,ko,de,ru}.json", { import: "default" });
// The two original languages stay synchronous for callers of setLang.
const base = import.meta.glob<Messages>("../../shared/i18n/messages/{drive,common,setup}/{en,zh}.json", { eager: true, import: "default" });
const loaded = new Map<LocaleId, Messages>();
for (const id of ["en", "zh"] as const) {
  loaded.set(id, Object.assign({}, ...["common", "drive", "setup"].map(domain =>
    base[`../../shared/i18n/messages/${domain}/${id}.json`])));
}
async function prepare(id: LocaleId) {
  if (loaded.has(id)) return;
  const domains = ["workspace", "publishing", "common", "drive", "setup"];
  const parts = await Promise.all(domains.map(domain =>
    loaders[`../../shared/i18n/messages/${domain}/${id}.json`]?.()));
  loaded.set(id, Object.assign({}, ...parts));
}
let currentLocale = detectLang();
export const getLocale = () => currentLocale;
export const localeReady = prepare(currentLocale);
const listeners = new Set<() => void>();

/** 同步 <html lang>，浏览器据此选择字体/断行与朗读、翻译行为 */
function syncDocumentLang(lang: LocaleId) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locales[lang].tag;
}

syncDocumentLang(currentLocale);

/** 暴露字典本体：单测校验每个 key 的 zh/en 都非空，防止漏译 */
export const dictionary = dictionaryEntries;

function detectLang(): LocaleId {
  const preferred = preview ? new URLSearchParams(location.search).get("lang") : null;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem("flaredrive.lang");
  } catch {
    // ignore persistence failures
  }
  const browser = browserLanguages();
  return resolveLocale([preferred, saved, ...browser], preview || embeddedDrive ? ids : released);
}

export function getLang(): Lang {
  // Unmigrated components still index binary COPY tables.
  return currentLocale === "zh" ? "zh" : "en";
}

function browserLanguages() {
  return typeof navigator === "undefined" ? [] : [...(navigator.languages ?? []), navigator.language];
}

let selection = 0;
export function setLang(value: LocaleId | "auto", persist = true) {
  const ticket = ++selection;
  const allowed = preview || embeddedDrive ? ids : released;
  const requested = value === "auto" ? browserLanguages() : [value];
  const lang = resolveLocale(requested, allowed);
  if (!loaded.has(lang)) {
    return prepare(lang).then(() => applySelection(ticket, value, lang, persist), () => false);
  }
  applySelection(ticket, value, lang, persist);
}

function applySelection(ticket: number, value: LocaleId | "auto", lang: LocaleId, persist: boolean) {
  if (selection !== ticket) return false;
  currentLocale = lang;
  if (preview && persist) {
    const url = new URL(location.href);
    if (value === "auto") url.searchParams.delete("lang");
    else url.searchParams.set("lang", lang);
    history.replaceState(history.state, "", url);
  }
  syncDocumentLang(lang);
  if (persist && !embeddedDrive) {
    try {
      if (value === "auto") localStorage.removeItem("flaredrive.lang");
      else localStorage.setItem("flaredrive.lang", lang);
    } catch {
      // The current session remains usable when storage is disabled.
    }
  }
  for (const listener of listeners) listener();
  return true;
}

export function subscribeLang(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 参数化翻译：translate("listingStats", { folders: 2, files: 5, size: "1 KB" }) */
export function translate(
  key: string,
  params?: Record<string, string | number>
): string {
  const entry = dictionaryEntries[key];
  const messages = loaded.get(currentLocale);
  const text = messages?.[key];
  // CJK summaries already contain their own counters and word order.
  if (messages && key === "listingStats" && params &&
      ["en", "de", "ru"].includes(currentLocale) && messages.folderCount && messages.fileCount) {
    const count = (name: string, value: number | string) =>
      translateMessage({ [currentLocale]: messages }, currentLocale, name, { count: value });
    return [count("folderCount", params.folders), count("fileCount", params.files), params.size].join(" · ");
  }
  if (messages && typeof text === "object")
    return translateMessage({ [currentLocale]: messages }, currentLocale, key, params);
  if (typeof text === "string") return interpolate(text, params);
  return interpolate(entry?.[getLang()] ?? entry?.en ?? key, params);
}

// Proxy 让现有 strings.xxx 用法在语言切换后自然返回对应语言（组件重渲染时读取）。
// 开发期 key 拼错会原样返回 key 名，便于发现。
export const strings = new Proxy(
  {},
  {
    get(_target, key: string) {
      if (typeof key !== "string") return "";
      return translate(key);
    },
  }
) as { [key: string]: string };

/** 订阅语言变化（App 根部用于触发整树重渲染） */
export function useLang(): LocaleId {
  React.useSyncExternalStore(subscribeLang, getLocale, getLocale);
  return getLocale();
}

export default strings;
