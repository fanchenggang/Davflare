export type LocaleId = "en" | "zh" | "zh-TW" | "ja" | "ko" | "de" | "ru";
export type ReleasedId = "en" | "zh" | "zh-TW" | "ja" | "ko" | "de" | "ru";
export const locales: Record<LocaleId, {
  name: string; tag: string; prefix: string; chrome: string; og: string;
}>;
export const released: readonly ReleasedId[];
export const ids: readonly LocaleId[];
export function matchLocale(input: unknown): LocaleId | undefined;
export function resolveLocale(preferences: readonly unknown[]): ReleasedId;
export function resolveLocale(preferences: readonly unknown[], available: readonly LocaleId[]): LocaleId;
export function requestLocale(header: string | null): ReleasedId;
export function requestLocale(header: string | null, available: readonly LocaleId[]): LocaleId;
export function sitePath(id: LocaleId, suffix?: string): string;
export function sponsorPath(id: LocaleId, center?: boolean): string;
