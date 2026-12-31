import { sha256Hex } from "../api/_apikey";
import * as sites from "../api/sites";
import * as images from "../api/images";
import * as trash from "../api/trash";
import { onRequestPost as bookmarks } from "../api/bookmarks";
import { isImageId, imageObjectKey, guessImageContentType } from "../_images";
import { isValidSlug } from "../_sites";
import { loadFeatureFlags } from "../_flags";
import {
  check,
  definition,
  invoke,
  need,
  ownerSpace,
  path,
  prepare,
  query,
  text,
  type Params,
  type Runtime,
} from "./base";
import type { Entry } from "../_bookmarks";

async function site(r: Runtime, p: Params) {
  ownerSpace(r);
  check((await loadFeatureFlags(r.ctx.env.BUCKET)).sites, "Sites disabled", 409);
  const slug = text(p.slug);
  check(isValidSlug(slug), "Invalid site slug");
  return slug;
}
async function imageVersion(r: Runtime, id: string) {
  check(isImageId(id), "Invalid image ID");
  const key = imageObjectKey(id);
  const img = await r.ctx.env.BUCKET.head(key);
  check(img, "Image unavailable", 404);
  return img.etag + ":" + (await r.ctx.env.BUCKET.head(key + ".metadata.json"))?.etag;
}
export const mediaActions = {
  site_check: query(
    "slug; check current deployment and source before publishing",
    async (r, p) => {
      const slug = await site(r, p);
      return invoke(r, sites.onRequestGet, "sites", "GET", undefined, { check: slug });
    },
    ["read", "publish"],
  ),
  site_stats: query(
    "Site sizes and object counts",
    async (r) => {
      ownerSpace(r);
      check((await loadFeatureFlags(r.ctx.env.BUCKET)).sites, "Sites disabled", 409);
      return invoke(r, sites.onRequestGet, "sites", "GET", undefined, { stats: "1" });
    },
    ["read", "publish"],
  ),
  site_deploy: definition(
    "publish",
    ["publish", "read", "modify"],
    "slug, path; publish a folder",
    async (r, p) => {
      const slug = await site(r, p),
        source = path(p.path);
      const existing = await invoke(r, sites.onRequestGet, "sites", "GET", undefined, { check: slug });
      const files = await r.ctx.env.BUCKET.list({ prefix: source + "/", limit: 500 });
      const target = await r.ctx.env.BUCKET.list({ prefix: "sites/" + slug + "/", limit: 500 });
      check(!target.truncated, "Too many site files for one review");
      check(!files.truncated && files.objects.length, "Select a folder with 1–500 objects");
      return prepare(
        { slug, source, existing, files: files.objects.map((f) => f.key) },
        () => invoke(r, sites.onRequestPost, "sites", "POST", { slug, source }),
        JSON.stringify([files.objects.map((f) => f.etag), target.objects.map((f) => [f.key, f.etag])]),
      );
    },
  ),
  site_remove: definition(
    "delete",
    ["delete", "publish", "read"],
    "slug; preserve configuration",
    async (r, p) => {
      const slug = await site(r, p);
      const page = await r.ctx.env.BUCKET.list({ prefix: "sites/" + slug + "/", limit: 500 });
      check(!page.truncated, "Too many objects for one review");
      return prepare(
        { slug, count: page.objects.length },
        () => invoke(r, sites.onRequestDelete, "sites", "DELETE", undefined, { slug }),
        JSON.stringify(page.objects.map((o) => [o.key, o.etag])),
      );
    },
  ),
  image_stats: query(
    "Hosted image inventory and total bytes",
    async (r) => {
      ownerSpace(r);
      const { images: rows } = await invoke<{ images: { size: number }[] }>(
        r,
        images.onRequestGet,
        "images",
      );
      return { items: rows, count: rows.length, bytes: rows.reduce((total, x) => total + x.size, 0) };
    },
    ["read", "publish"],
  ),
  image_publish: definition(
    "publish",
    ["read", "publish", "upload"],
    "path; publish an existing image up to 20 MiB",
    async (r, p) => {
      ownerSpace(r);
      const source = path(p.path),
        name = source.split("/").pop()!;
      const meta = await r.ctx.env.BUCKET.head(source);
      const type = guessImageContentType(meta?.httpMetadata?.contentType, name);
      check(
        meta && type && meta.size > 0 && meta.size <= 20 * 1024 * 1024,
        "Expected an image up to 20 MiB",
      );
      return prepare(
        { path: source, size: meta.size, type },
        async () => {
          const file = await r.ctx.env.BUCKET.get(source, { onlyIf: { etagMatches: meta.etag } });
          check(file && "body" in file, "Changed since preview", 409);
          return invoke(
            r,
            images.onRequestPost,
            "images",
            "POST",
            new File([await file.arrayBuffer()], name, { type }),
          );
        },
        meta.etag,
      );
    },
  ),
  image_rename: definition("publish", ["read", "modify", "publish"], "id, name", async (r, p) => {
    ownerSpace(r);
    const id = text(p.id),
      name = text(p.name);
    return prepare(
      { id, name },
      () => invoke(r, images.onRequestPatch, "images", "PATCH", { name }, { id }),
      await imageVersion(r, id),
    );
  }),
  image_remove: definition("delete", ["delete", "publish"], "id", async (r, p) => {
    ownerSpace(r);
    const id = text(p.id);
    return prepare(
      { id },
      () => invoke(r, images.onRequestDelete, "images", "DELETE", undefined, { id }),
      await imageVersion(r, id),
    );
  }),
  trash_recover: definition(
    "write",
    ["read", "modify"],
    "id (trashKey from trash_entries)",
    async (r, p) => {
      const id = text(p.id);
      check(/^\d+-[a-zA-Z0-9-]+$/.test(id));
      const obj = await r.ctx.env.BUCKET.get("_$flaredrive$/trash/" + id + ".json");
      check(obj, "Missing entry", 404);
      const { originalKey, items } = await obj.json<{ originalKey: string; items: { source: string }[] }>();
      const paths = [path(originalKey), ...items.map((x) => path(x.source))];
      need(r, "modify", ...paths);
      need(r, "read", ...paths);
      for (const key of new Set(paths))
        check(!(await r.ctx.env.BUCKET.head(key)), "Restore destination already exists", 409);
      return prepare(
        { id, originalKey, count: items.length },
        async () => {
          const [row] = await invoke<{ status: string }[]>(
            r,
            trash.onRequestPost,
            "trash",
            "POST",
            { trashKeys: [id] },
            { action: "restore" },
          );
          check(row.status === "restored", "Restore failed", 409);
          return row;
        },
        obj.etag,
      );
    },
  ),
  bookmark_check: definition(
    "content",
    ["read"],
    "library?, ids[] up to 10; HEAD only for sites in BOOKMARK_CHECK_HOSTS",
    async (r, p) => {
      const library = path(p.library ?? "bookmarks");
      need(r, "read", library);
      check(Array.isArray(p.ids) && p.ids.length && p.ids.length <= 10);
      const hosts = (r.ctx.env.BOOKMARK_CHECK_HOSTS ?? "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      check(hosts.length, "Configure BOOKMARK_CHECK_HOSTS first", 409);
      const targets: { id: string; url: string }[] = [];
      for (const id of p.ids.map(text)) {
        const { item } = await invoke<{ item: Entry }>(r, bookmarks, "bookmarks", "POST", {
          action: "get",
          id,
          library,
        });
        const url = new URL(item.url);
        check(
          !item.deleted &&
            url.protocol === "https:" &&
            !url.username &&
            !url.password &&
            !url.port &&
            hosts.includes(url.hostname),
          "Host not enabled",
          403,
        );
        targets.push({ id, url: url.href });
      }
      return prepare(
        {
          targets: targets.map((x) => ({ id: x.id, host: new URL(x.url).hostname })),
          purpose: "Check selected URLs with HEAD (no redirects)",
        },
        async () => {
          return Promise.all(
            targets.map(async (x) => {
              try {
                const result = await fetch(x.url, {
                  method: "HEAD",
                  redirect: "manual",
                  signal: AbortSignal.timeout(5000),
                });
                const code = result.status;
                return {
                  id: x.id,
                  code,
                  status:
                    code === 404 || code === 410
                      ? "missing"
                      : code === 401 || code === 403
                        ? "restricted"
                        : result.ok
                          ? "ok"
                          : code >= 300 && code < 400
                            ? "redirect"
                            : "unknown",
                };
              } catch {
                return { id: x.id, status: "unreachable" };
              }
            }),
          );
        },
        await sha256Hex(JSON.stringify(targets)),
      );
    },
  ),
};
