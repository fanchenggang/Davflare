import type { LocaleId } from "../shared/i18n/resolve.mjs";
export type SponsorKey = "sponsor" | "close" | "intro" | "thankYou" | "duskPreview" | "appearance" | "apply" | "support" | "already" | "cached" | "restore" | "colors" | "storage" | "button" | "thanks" | "driveActive" | "localActive" | "cannotSync" | "localScope" | "retry" | "removeDrive" | "activateDrive" | "removeLocal" | "activateOffline" | "confirmDrive" | "confirmLocal" | "badKey" | "connection" | "storageError" | "websiteIntro" | "websiteHelp" | "gratitude" | "removeAll" | "invalidKey" | "dusk" | "help" | "driveIntro" | "preview" | "offline" | "trusted" | "guides" | "releases" | "check" | "latest" | "update" | "failed" | "star" | "authorLink";
export const sponsorCopy: Record<LocaleId, Record<SponsorKey, string>>;
export function sponsorLocale(value: unknown): LocaleId;
export function sponsorText(id: LocaleId): (key: SponsorKey) => string;
