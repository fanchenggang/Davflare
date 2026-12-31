import { inScope } from "../../shared/keyPolicy";
import * as shares from "../api/shares";
import * as collects from "../api/collects";
import { sha256Hex, isCollectionObject } from "../api/_apikey";
import { check, definition, invoke, need, path, prepare, query, type Params, type Runtime } from "./base";

type Link = {
  key?: string;
  folder?: string;
  token: string;
  url: string;
  extractCode?: string;
  expiresAt?: string;
  status?: string;
  usage?: unknown;
  limit?: number;
  views?: number;
  downloads?: number;
  pendingCount?: number;
};

export async function links(r: Runtime, collect: boolean) {
  const rows = await invoke<Link[]>(
    r,
    collect ? collects.onRequestGet : shares.onRequestGet,
    collect ? "collects" : "shares",
  );
  return Promise.all(
    rows
      .filter((row) => inScope(r.key.policy, row.folder ?? row.key!))
      .map(async (row) => {
        const { token, url, extractCode, ...meta } = row;
        const status =
          meta.status ??
          (meta.expiresAt && Date.parse(meta.expiresAt) <= Date.now() ? "expired" : "active");
        // The public token is a capability. The management ID must not be one.
        return { token, meta: { ...meta, id: await sha256Hex(token), status } };
      }),
  );
}
export async function listLinks(r: Runtime, p: Params, collect: boolean) {
  const rows = await links(r, collect);
  return rows
    .map((x) => x.meta)
    .filter(
      (x) =>
        (!p.status || p.status === x.status) &&
        (p.days === undefined ||
          (!!x.expiresAt &&
            Date.parse(x.expiresAt) >= Date.now() &&
            Date.parse(x.expiresAt) <= Date.now() + Number(p.days) * 86400000)),
    );
}
async function manage(r: Runtime, p: Params, action: "renew" | "disable" | "revoke" | "limit") {
  const collect = action === "disable";
  const row = (await links(r, collect)).find((x) => x.meta.id === p.id);
  check(row, "Link unavailable", 404);
  const { token, meta } = row;
  need(r, "share", path(meta.folder ?? meta.key));
  const summary = {
    id: p.id,
    path: meta.folder ?? meta.key,
    expiresAt: meta.expiresAt,
    pendingUploads: meta.pendingCount,
  };
  if (collect)
    return prepare(
      { ...summary, warning: "Pending uploads will stop" },
      async () => {
        await invoke(r, collects.onRequestPatch, "collects", "PATCH", { disabled: true }, { token });
        return { disabled: true };
      },
      JSON.stringify(summary),
    );
  if (action === "revoke")
    return prepare(
      summary,
      () => invoke(r, shares.onRequestDelete, "shares", "DELETE", undefined, { token }),
      JSON.stringify(summary),
    );
  const record = await r.ctx.env.BUCKET.get("_$flaredrive$/shares/" + token + ".json");
  check(record, "Link unavailable", 404);
  const data = await record.json<Params>();
  if (action === "limit")
    check(Number.isSafeInteger(p.limit) && Number(p.limit) >= 0 && Number(p.limit) <= 1000000);
  const patch =
    action === "renew"
      ? { extendDays: 7 }
      : {
          limit: p.limit,
          accent: data.accent || "#ed7300",
          logo: data.logo,
          brand: data.brand,
          track: data.track,
          hideAttribution: data.hideAttribution,
        };
  return prepare(
    { ...summary, ...patch },
    () => invoke(r, shares.onRequestPatch, "shares", "PATCH", patch, { token }, record.httpEtag),
    record.etag,
  );
}

export const linkActions = {
  share_links: query(
    "status?: active|expired, days?: expiring within N days; returns management ids and counters",
    (r, p) => listLinks(r, p, false),
    ["read", "share"],
  ),
  collect_links: query("status?, days?; list inboxes with usage", (r, p) => listLinks(r, p, true), [
    "read",
    "share",
  ]),
  share_new: definition(
    "share",
    ["read", "share"],
    "path, expiresInHours?, limit?, extractCode?",
    async (r, p) => {
      const key = path(p.path);
      need(r, "read", key);
      need(r, "share", key);
      const obj = await r.ctx.env.BUCKET.head(key);
      const folder = !obj || isCollectionObject(obj);
      if (!obj)
        check(
          (await r.ctx.env.BUCKET.list({ prefix: key + "/", limit: 1 })).objects.length,
          "File not found",
          404,
        );
      check(
        p.extractCode === undefined ||
          (typeof p.extractCode === "string" &&
            p.extractCode.trim().length >= 4 &&
            p.extractCode.trim().length <= 32),
        "Expected a 4–32 character code",
      );
      check(
        p.limit === undefined ||
          (Number.isSafeInteger(p.limit) && Number(p.limit) >= 0 && Number(p.limit) <= 1000000),
      );
      const body = { key, expiresInHours: p.expiresInHours, limit: p.limit, extractCode: p.extractCode };
      if (body.expiresInHours !== undefined)
        check(
          typeof body.expiresInHours === "number" &&
            body.expiresInHours > 0 &&
            Number.isFinite(body.expiresInHours),
        );
      return prepare(
        {
          path: key,
          folder,
          expiresInHours: p.expiresInHours ?? null,
          limit: p.limit ?? 0,
          protected: !!p.extractCode,
        },
        () => invoke(r, shares.onRequestPost, "shares", "POST", body),
        obj?.etag,
      );
    },
  ),
  share_renew: definition("share", ["read", "share"], "id from share_links; extends 7 days", (r, p) =>
    manage(r, p, "renew"),
  ),
  share_limit: definition("share", ["read", "share"], "id, limit (0 removes limit)", (r, p) =>
    manage(r, p, "limit"),
  ),
  share_stop: definition("share", ["read", "share"], "id from share_links", (r, p) =>
    manage(r, p, "revoke"),
  ),
  collect_new: definition(
    "share",
    ["upload", "share"],
    "path (folder), expiresInHours? (1–168), note?",
    async (r, p) => {
      const folder = path(p.path);
      need(r, "upload", folder);
      need(r, "share", folder);
      const body = { folder, expiresInHours: p.expiresInHours ?? 48, note: p.note };
      check(
        typeof body.expiresInHours === "number" && body.expiresInHours > 0 && body.expiresInHours <= 168,
        "Invalid inbox lifetime",
      );
      return prepare(body, () => invoke(r, collects.onRequestPost, "collects", "POST", body));
    },
  ),
  collect_disable: definition(
    "share",
    ["read", "share"],
    "id from collect_links; stops pending uploads",
    (r, p) => manage(r, p, "disable"),
  ),
};
