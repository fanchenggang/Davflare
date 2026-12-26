export function activeBadge(): Promise<boolean>;
export function saveBadge(key: string): Promise<boolean>;
export function removeBadge(): Promise<void>;
export function subscribeBadge(update: () => void): () => void;
export function sponsorLink(zh: boolean, center?: boolean): string;
