import { validPath, permits, type Permission } from "../../shared/keyPolicy";
import type { Env, Handler, RequestContext } from "../../worker/http";
import { type StoredApiKey, utf8ToBase64, bindActionRequest } from "../api/_apikey";
import { StorageError } from "../_storage";

export type Params = Record<string, unknown>;
export type Runtime = { ctx: RequestContext<Env>; key: StoredApiKey };
export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function check(value: unknown, message = "Invalid parameters", status = 400): asserts value {
  if (!value) throw new Failure(status, message);
}
export function problem(e: unknown) {
  return e instanceof StorageError || e instanceof Failure
    ? { status: e.status, error: e.message }
    : { status: 503, error: "Unconfirmed operation. Check the result before retrying." };
}
export function path(raw: unknown) {
  check(validPath(raw), "A canonical relative path is required");
  return raw;
}
export function need(r: Runtime, right: Permission, ...paths: string[]) {
  check(permits(r.key.policy, right, ...paths), "Outside key scope or permission denied", 403);
}
export function ownerSpace(r: Runtime) {
  check(r.key.policy?.directories === "all", "Requires an explicitly authorized all-directory key", 403);
}
export function text(value: unknown) {
  check(typeof value === "string" && value.trim().length && value.length <= 1024);
  return value;
}
export const taskId = () => crypto.randomUUID();
export function params(v: unknown): Params {
  check(v && typeof v === "object" && !Array.isArray(v));
  return v as Params;
}

// Only invoke explicitly imported handlers with server-constructed parameters.
// Neither URLs nor authentication headers are forwarded from an action payload.
export async function invoke<T = unknown>(
  r: Runtime,
  handler: Handler<Env>,
  endpoint: string,
  method = "GET",
  data?: unknown,
  query: Record<string, string> = {},
  etag?: string,
) {
  const { env } = r.ctx;
  const url = new URL("/api/" + endpoint, r.ctx.request.url);
  url.search = new URLSearchParams(query).toString();
  const headers = new Headers({ "Content-Type": "application/json", "X-Davflare-UI": "1" });
  if (etag) headers.set("If-Match", etag);
  headers.set("Authorization", "Basic " + utf8ToBase64(env.WEBDAV_USERNAME + ":" + env.WEBDAV_PASSWORD));
  const binary = typeof File !== "undefined" && data instanceof File;
  if (binary) {
    headers.set("Content-Type", data.type);
    headers.set("X-File-Name", encodeURIComponent(data.name));
  }
  const request = new Request(url, {
    method,
    headers,
    body: binary ? data : data === undefined ? undefined : JSON.stringify(data),
  });
  bindActionRequest(request, r.key);
  const response = await handler({ ...r.ctx, request, data: {} });
  if (!response.ok)
    throw new Failure(response.status, (await response.text()).slice(0, 320) || "Operation failed");
  const raw = await response.text();
  return (raw ? JSON.parse(raw) : { ok: true }) as T;
}

export type Prepared = {
  summary: Params;
  version?: string;
  run: () => Promise<unknown>;
};
export type Kind = "query" | "content" | "write" | "delete" | "share" | "publish";
export type Definition = {
  kind: Kind;
  rights: Permission[];
  usage: string;
  prepare: (r: Runtime, p: Params) => Promise<Prepared>;
};
export const prepare = (summary: Params, run: Prepared["run"], version?: string): Prepared => ({
  summary,
  run,
  version,
});
export const definition = (
  kind: Kind,
  rights: Permission[],
  usage: string,
  fn: Definition["prepare"],
): Definition => ({ kind, rights, usage, prepare: fn });
export const query = (
  usage: string,
  run: (r: Runtime, p: Params) => Promise<unknown>,
  rights: Permission[] = ["read"],
) => definition("query", rights, usage, async (r, p) => prepare({}, () => run(r, p)));
