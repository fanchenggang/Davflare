/** No upstream secrets in the browser or in the adapter contract. */
export type Mount = {
  id: string;
  name: string;
  enabled: boolean;
  targetRevision: number;
  root: string;
} & ({ kind: "webdav"; endpoint: string } | { kind: "worker"; binding: string; profile: string });

export interface MountConfig {
  mounts: Mount[];
  bindings: string[];
  revision: string;
}

export interface Entry {
  name: string;
  isDir: boolean;
  size: number | null;
  contentType: string;
  modified?: string;
}

export interface Listing {
  items: Entry[];
  nextCursor?: string;
}

export interface ExternalLink {
  token: string;
  mountId: string;
  targetRevision: number;
  path: string;
  name: string;
  isDir: boolean;
  createdAt: string;
  expiresAt: string | null;
  hasExtractCode: boolean;
}
