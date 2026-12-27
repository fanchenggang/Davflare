// Stored references never contain a second copy of the private library.
export type Source =
  | { kind: "file"; key: string }
  | { kind: "bookmark"; library: string; bookmarkId: string };
export type Member = Source & {
  id: string;
  title: string;
  url?: string;
  identity: string;
  version?: string;
  snapshotOnly?: boolean;
  size?: number;
  image?: string;
};
export type Publication = {
  token: string;
  mode: "live" | "snapshot";
  generation: string;
  title: string;
  attribution: boolean;
  items: Member[];
  publishedAt: string;
};
export type CollectionRecord = {
  schema: 1;
  id: string;
  title: string;
  pinned: boolean;
  revision: string;
  updatedAt: string;
  items: Member[];
  publication?: Publication;
  deleted?: boolean;
};
export type Collection = CollectionRecord & {
  etag: string;
  unavailable?: string[];
};
export function sourceId(item: Source) {
  return item.kind === "file"
    ? JSON.stringify([item.key])
    : JSON.stringify([item.library, item.bookmarkId]);
}
