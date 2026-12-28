// Only the HTML domains belong in the Worker. Never load the React application dictionary here.
import { locales, requestLocale, type LocaleId } from "../shared/i18n/resolve.mjs";
import { interpolate } from "../shared/i18n/format.mjs";
import ven from "../shared/i18n/messages/visitor/en.json";
import vzh from "../shared/i18n/messages/visitor/zh.json";
import vzhTW from "../shared/i18n/messages/visitor/zh-TW.json";
import vja from "../shared/i18n/messages/visitor/ja.json";
import vko from "../shared/i18n/messages/visitor/ko.json";
import vde from "../shared/i18n/messages/visitor/de.json";
import vru from "../shared/i18n/messages/visitor/ru.json";
import pen from "../shared/i18n/messages/publishing/en.json";
import pzh from "../shared/i18n/messages/publishing/zh.json";
import pzhTW from "../shared/i18n/messages/publishing/zh-TW.json";
import pja from "../shared/i18n/messages/publishing/ja.json";
import pko from "../shared/i18n/messages/publishing/ko.json";
import pde from "../shared/i18n/messages/publishing/de.json";
import pru from "../shared/i18n/messages/publishing/ru.json";
export { locales, type LocaleId };
export const visitor = { "en": ven, "zh": vzh, "zh-TW": vzhTW, "ja": vja, "ko": vko, "de": vde, "ru": vru };
const publishing: Record<LocaleId, Record<string, string>> = {
  "en": pen, "zh": pzh, "zh-TW": pzhTW, "ja": pja, "ko": pko, "de": pde, "ru": pru
};

export function visitorLanguage(request: Request) {
  return requestLocale(request.headers.get("Accept-Language"));
}

export function publishedText(lang: LocaleId, key: string, params?: Record<string, string | number>) {
  return interpolate(publishing[lang]?.[key] ?? publishing.en[key] ?? key, params);
}
