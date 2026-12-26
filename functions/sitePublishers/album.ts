import { featureDisabledResponse, loadFeatureFlags } from "../_flags";
import { SITES_PREFIX, normalizeSitesHost, recordSiteSource } from "../_sites";
import { ALBUM_MANIFEST_NAME, albumNameCandidate, checkAlbumLimits, isSafeManifestRel, pageLabel, pageLang, rasterExtension, renderAlbumPage } from "../sitePages";
import { loadOwnedSiteRels, writeEarlySiteManifest } from "../siteManifest";
import { deleteSiteKeys, putGeneratedSiteIndex } from "../siteIndex";
import { copyObject, isCollectionObject, jsonResponse, normalizeFileKey, textResponse } from "../api/_apikey";

import { SitesApiEnv } from "./config";

export async function publishAlbum(
  env: SitesApiEnv,
  slug: string,
  album: unknown
): Promise<Response> {
  const flags = await loadFeatureFlags(env.BUCKET);
  if (!flags.sites) return featureDisabledResponse();
  if (album === null || typeof album !== "object" || Array.isArray(album)) {
    return textResponse("bad album", 400);
  }
  const body = album as { lang?: unknown; title?: string; files?: unknown };
  if (!Array.isArray(body.files)) return textResponse("bad album", 400);
  if (body.files.length > 5000) return textResponse("bad album", 400);

  const lang = pageLang(body.lang);
  const titleRaw = typeof body.title === "string" ? body.title.trim() : "";
  const title = (titleRaw || pageLabel(lang, "siteAlbumHeading")).slice(0, 200);

  const seen = new Set<string>();
  const rasters: Array<{ key: string; name: string }> = [];
  for (const item of body.files) {
    if (typeof item !== "string") return textResponse("bad album", 400);
    const key = normalizeFileKey(item);
    if (key instanceof Response) return key;
    if (seen.has(key)) continue;
    seen.add(key);
    const base = key.split("/").pop() || "";
    if (!rasterExtension(base)) continue;
    rasters.push({ key, name: base });
  }

  const limited = checkAlbumLimits(rasters.length, 0);
  if (!limited.ok && limited.error.startsWith("album image limit exceeded")) {
    return textResponse(limited.error, 400);
  }
  if (!limited.ok && limited.error === "no album images") {
    return textResponse(limited.error, 400);
  }

  let bytes = 0;
  const sized: Array<{ key: string; name: string; size: number }> = [];
  for (const file of rasters) {
    const head = await env.BUCKET.head(file.key);
    if (head === null) return textResponse("album file not found", 404);
    if (isCollectionObject(head)) continue;
    bytes += head.size;
    sized.push({ ...file, size: head.size });
    const after = checkAlbumLimits(sized.length, bytes);
    if (!after.ok && after.error.startsWith("album size limit exceeded")) {
      return textResponse(after.error, 400);
    }
    if (!after.ok && after.error.startsWith("album image limit exceeded")) {
      return textResponse(after.error, 400);
    }
  }
  const finalLimits = checkAlbumLimits(sized.length, bytes);
  if (!finalLimits.ok) return textResponse(finalLimits.error, 400);

  const prefix = `${SITES_PREFIX}${slug}/`;
  const manifestKey = `${prefix}${ALBUM_MANIFEST_NAME}`;
  const indexKey = `${prefix}index.html`;
  // 通用清单：相册清单与其它 kind（公开目录 / 文档站）的清单都算「上次发布拥有的路径」
  const oldRels = await loadOwnedSiteRels(env.BUCKET, prefix);
  const manifestKeys = new Set<string>();
  for (const rel of oldRels) {
    if (!isSafeManifestRel(rel)) continue;
    manifestKeys.add(`${prefix}${rel}`);
  }

  const used = new Set<string>();
  const planned: Array<{ key: string; name: string; size: number }> = [];
  for (const file of sized) {
    let chosen: string | null = null;
    for (let attempt = 1; attempt <= 10000; attempt += 1) {
      const candidate = albumNameCandidate(file.name, attempt);
      if (!candidate) continue;
      if (used.has(candidate.toLowerCase())) continue;
      const dest = `${prefix}${candidate}`;
      const head = await env.BUCKET.head(dest);
      if (head !== null && !manifestKeys.has(dest)) continue;
      chosen = candidate;
      break;
    }
    if (!chosen) return textResponse("bad album", 400);
    used.add(chosen.toLowerCase());
    planned.push({ key: file.key, name: chosen, size: file.size });
  }

  const sourceKeys = new Set(planned.map((file) => file.key));
  const newKeys = new Set<string>([indexKey, manifestKey]);
  for (const file of planned) newKeys.add(`${prefix}${file.name}`);

  // 删除 / 复制之前先写预清单（#146 跟进）：发布途中站点已按相册处理
  await writeEarlySiteManifest(env.BUCKET, prefix, "album", [
    ...oldRels,
    ...planned.map((file) => file.name),
    "index.html",
  ]);

  // 首页走回收站兜底（#177）：清单记着、实际是用户文件的 index.html 不硬删
  await deleteSiteKeys(
    env.BUCKET,
    prefix,
    oldRels
      .filter((rel) => isSafeManifestRel(rel))
      .map((rel) => `${prefix}${rel}`)
      .filter((key) => key.startsWith(prefix) && !sourceKeys.has(key))
  );

  const images: Array<{ name: string; src: string }> = [];
  for (const file of planned) {
    const dest = `${prefix}${file.name}`;
    const error = await copyObject(env.BUCKET, file.key, dest, { overwrite: true });
    if (error) return error;
    images.push({ name: file.name, src: encodeURIComponent(file.name) });
  }

  await recordSiteSource(env.BUCKET, slug, null);
  const html = renderAlbumPage({ lang, title, images });
  await putGeneratedSiteIndex(env.BUCKET, prefix, html);
  const manifestFiles = [
    ...planned.map((file) => file.name),
    "index.html",
    ALBUM_MANIFEST_NAME,
  ];
  await env.BUCKET.put(
    manifestKey,
    JSON.stringify({ version: 1, kind: "album", files: manifestFiles }),
    { httpMetadata: { contentType: "application/json; charset=utf-8" } }
  );

  await deleteSiteKeys(
    env.BUCKET,
    prefix,
    oldRels
      .filter((rel) => isSafeManifestRel(rel))
      .map((rel) => `${prefix}${rel}`)
      .filter((key) => key.startsWith(prefix) && !newKeys.has(key))
  );

  return jsonResponse({
    slug,
    kind: "album",
    copied: planned.length,
    bytes,
    sitesHost: normalizeSitesHost(env.SITES_HOST) || null,
  });
}
