import type { LocaleId } from "./resolve.mjs";
type Params = Record<string, string | number>;
type Messages = Record<string, string | Record<string, string>>;
export function interpolate(text: string, params?: Params): string;
export function formatNumber(id: LocaleId, value: number, options?: Intl.NumberFormatOptions): string;
export function formatMoney(id: LocaleId, value: number, currency: string): string;
export function formatDate(id: LocaleId, value: number | Date, options?: Intl.DateTimeFormatOptions): string;
export function translateMessage(catalog: Partial<Record<LocaleId, Messages>>, id: LocaleId, key: string, params?: Params): string;
