import type { Mount } from "../../shared/mounts";
import { isInternalKey, verifyBasicAuth } from "../api/_apikey";

export interface MountEnv {
  BUCKET: R2Bucket;
  WEBDAV_USERNAME?: string;
  WEBDAV_PASSWORD?: string;
  MOUNTS_KEY?: string;
  MOUNTS_PREVIOUS_KEY?: string;
}

export type Credentials = { username: string; password: string };
type Envelope = { iv: string; ciphertext: string };
export type Stored = Mount & { secret?: Envelope };
const KEY = "_$flaredrive$/mounts.json";

export class MountError extends Error {
  constructor(
    public status: number,
    code: string,
  ) {
    super(code);
  }
}
export function failure(error: unknown) {
  const known = error instanceof MountError;
  return Response.json(
    { code: known ? error.message : "UPSTREAM_ERROR" },
    {
      status: known ? error.status : 502,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export function checkOwner(request: Request, env: MountEnv) {
  if (!env.MOUNTS_KEY) throw new MountError(404, "DISABLED");
  if (
    !env.WEBDAV_USERNAME ||
    !env.WEBDAV_PASSWORD ||
    !verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD)
  )
    throw new MountError(401, "LOGIN");
  const origin = request.headers.get("Origin");
  if (request.headers.get("X-Davflare-UI") !== "1" || (origin && origin !== new URL(request.url).origin))
    throw new MountError(403, "FORBIDDEN");
}

export function cleanPath(value: unknown, allowEmpty = true): string {
  if (value === "" && allowEmpty) return "";
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    value.split("/").some((s) => !s || s === "." || s === "..") ||
    /[\\\u0000-\u001f\u007f]|%(?:25|2f|5c|2e)/i.test(value) ||
    isInternalKey(value)
  )
    throw new MountError(400, "INVALID_PATH");
  return value;
}
export function field(value: unknown, max = 120): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\r\n\0]/.test(value))
    throw new MountError(400, "INVALID_FIELD");
  return value.trim();
}

// Only absolute public HTTPS hostnames. Never follow redirects with credentials.
export function endpoint(value: unknown, origin: string) {
  let url: URL;
  try {
    url = new URL(field(value, 2048));
  } catch {
    throw new MountError(400, "INVALID_ENDPOINT");
  }
  const host = url.hostname;
  if (
    url.protocol !== "https:" ||
    url.origin === origin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) ||
    /\.(localhost|local|internal|lan|home|invalid|test)$/i.test(host)
  )
    throw new MountError(400, "INVALID_ENDPOINT");
  return url.href.replace(/\/+$/, "");
}

const encoder = new TextEncoder();
function decode(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes));
}
async function importKey(value: string) {
  try {
    const bytes = decode(value);
    if (bytes.length === 32)
      return await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  } catch {
    /* invalid deployment secret */
  }
  throw new MountError(503, "INVALID_KEY");
}
function aad(mount: Stored) {
  return encoder.encode(JSON.stringify([1, mount.id, mount.kind === "webdav" && mount.endpoint]));
}
async function seal(env: MountEnv, mount: Stored, credentials: Credentials): Promise<Envelope> {
  const key = await importKey(env.MOUNTS_KEY!);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = encoder.encode(JSON.stringify(credentials));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad(mount) },
    key,
    data,
  );
  return { iv: encode(iv), ciphertext: encode(new Uint8Array(encrypted)) };
}
export async function credentials(env: MountEnv, mount: Stored): Promise<Credentials> {
  for (const value of [env.MOUNTS_KEY, env.MOUNTS_PREVIOUS_KEY]) {
    if (!value || !mount.secret) continue;
    try {
      const key = await importKey(value);
      const raw = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: decode(mount.secret.iv),
          additionalData: aad(mount),
        },
        key,
        decode(mount.secret.ciphertext),
      );
      return JSON.parse(new TextDecoder().decode(raw));
    } catch {
      /* Try the previous key during rotation. */
    }
  }
  throw new MountError(503, "CREDENTIALS_LOCKED");
}

export function bindings(env: MountEnv) {
  return Object.entries(env)
    .filter(
      ([key, binding]) => /^MOUNT_WORKER_[A-Z0-9_]+$/.test(key) && typeof binding?.fetch === "function",
    )
    .map(([key]) => key);
}

export function publicMount({ secret, ...mount }: Stored): Mount {
  return mount;
}
export async function readStore(env: MountEnv) {
  const object = await env.BUCKET.get(KEY);
  if (!object) return { mounts: [] as Stored[], revision: "new" };
  try {
    const data = await object.json<{ version: number; mounts: Stored[] }>();
    if (
      data.version === 1 &&
      Array.isArray(data.mounts) &&
      data.mounts.every(
        (m) =>
          m &&
          typeof m.id === "string" &&
          (m.kind === "webdav" || m.kind === "worker") &&
          Number.isInteger(m.targetRevision),
      )
    )
      return { mounts: data.mounts, revision: object.etag };
  } catch {
    /* Never replace an unreadable registry. */
  }
  throw new MountError(503, "INVALID_CONFIG");
}
export async function saveStore(env: MountEnv, mounts: Stored[], revision: string) {
  const result = await env.BUCKET.put(KEY, JSON.stringify({ version: 1, mounts }), {
    onlyIf: revision === "new" ? { etagDoesNotMatch: "*" } : { etagMatches: revision },
    httpMetadata: { contentType: "application/json" },
  });
  if (!result) throw new MountError(409, "STALE_CONFIG");
  return result.etag;
}

export async function prepare(
  env: MountEnv,
  origin: string,
  input: Record<string, unknown>,
  prev?: Stored,
): Promise<Stored> {
  const root = cleanPath(field(input.root || "/", 2048).replace(/^\/+|\/+$/g, ""));
  const targetRevision = prev?.targetRevision || 1;
  const base = {
    name: field(input.name, 80),
    root,
    targetRevision,
    enabled: input.enabled !== false,
    id: prev?.id || crypto.randomUUID(),
  };
  if (input.kind === "worker") {
    const binding = field(input.binding);
    const profile = field(input.profile);
    if (!bindings(env).includes(binding)) throw new MountError(503, "BINDING_MISSING");
    if (
      prev &&
      (prev.kind !== "worker" || prev.binding !== binding || prev.profile !== profile || prev.root !== root)
    )
      base.targetRevision++;
    return { ...base, kind: "worker", binding, profile };
  }
  if (input.kind !== "webdav") throw new MountError(400, "INVALID_FIELD");
  const url = endpoint(input.endpoint, origin);
  const mount: Stored = { ...base, kind: "webdav", endpoint: url };
  const same = prev?.kind === "webdav" && prev.endpoint === url;
  if (prev && (!same || prev.root !== root)) mount.targetRevision++;
  if (same && !input.password && !input.username) {
    mount.secret = await seal(env, mount, await credentials(env, prev));
  } else {
    const username = field(input.username, 256);
    if (
      username.includes(":") ||
      typeof input.password !== "string" ||
      !input.password ||
      input.password.length > 2048
    )
      throw new MountError(400, "INVALID_FIELD");
    // A new login may point to a different account. Invalidate existing grants.
    if (same && prev.root === root) mount.targetRevision++;
    mount.secret = await seal(env, mount, { username, password: input.password });
  }
  return mount;
}

export function resolveMount(mounts: Stored[], id: string, revision: number) {
  const mount = mounts.find((m) => m.id === id);
  if (!mount?.enabled || mount.targetRevision !== revision) throw new MountError(404, "MOUNT_UNAVAILABLE");
  return mount;
}
