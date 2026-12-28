import type { ExternalLink } from "../../shared/mounts";
import { sha256Hex } from "../api/_apikey";
import { MountError, MountEnv, Stored, cleanPath, resolveMount } from "./store";
import { provider } from "./provider";

const PREFIX = "_$flaredrive$/mount-shares/";
export const externalToken = /^ext_[a-f0-9]{32}$/;

export interface Grant extends ExternalLink {
  codeHash?: string;
  cookie?: string;
}

function visible({ codeHash, cookie, ...link }: Grant) {
  return link;
}

export async function getGrant(bucket: R2Bucket, token: string) {
  if (!externalToken.test(token)) throw new MountError(404, "NOT_FOUND");
  const object = await bucket.get(PREFIX + token + ".json");
  if (!object) throw new MountError(404, "NOT_FOUND");
  const grant = await object.json<Grant>();
  if (
    grant.token !== token ||
    !grant.path ||
    typeof grant.isDir !== "boolean" ||
    (grant.hasExtractCode && (!grant.codeHash || !grant.cookie))
  )
    throw new MountError(404, "NOT_FOUND");
  if (grant.expiresAt !== null && !(Date.parse(grant.expiresAt) > Date.now()))
    throw new MountError(410, "EXPIRED");
  return grant;
}

export async function createLink(
  env: MountEnv,
  origin: string,
  mounts: Stored[],
  id: string,
  input: Record<string, unknown>,
) {
  const mount = resolveMount(mounts, id, Number(input.targetRevision));
  const path = cleanPath(input.path, false);
  const code = String(input.extractCode || "").trim();
  const hours = Number(input.expiresInHours ?? 0);
  if (
    (code && (code.length < 4 || code.length > 32)) ||
    !Number.isSafeInteger(hours) ||
    hours < 0 ||
    hours > 87600
  )
    throw new MountError(400, "INVALID_FIELD");
  const item = await (await provider(env, mount, origin)).stat(path);
  if (item.isDir !== input.isDir) throw new MountError(409, "TARGET_CHANGED");
  const token = "ext_" + crypto.randomUUID().replaceAll("-", "");
  const grant: Grant = {
    token,
    path,
    mountId: id,
    targetRevision: mount.targetRevision,
    name: path.split("/").pop()!,
    isDir: item.isDir,
    createdAt: new Date().toISOString(),
    expiresAt: hours ? new Date(Date.now() + hours * 3600000).toISOString() : null,
    hasExtractCode: !!code,
    ...(code ? { codeHash: await sha256Hex(token + ":" + code), cookie: crypto.randomUUID() } : {}),
  };
  const saved = await env.BUCKET.put(PREFIX + token + ".json", JSON.stringify(grant), {
    onlyIf: { etagDoesNotMatch: "*" },
  });
  if (!saved) throw new MountError(409, "STALE_CONFIG");
  return visible(grant);
}

export async function links(bucket: R2Bucket, token?: string) {
  if (token !== undefined) {
    if (!externalToken.test(token)) throw new MountError(400, "INVALID_PATH");
    await bucket.delete(PREFIX + token + ".json");
    return { revoked: true };
  }
  const shares: ExternalLink[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: PREFIX, cursor });
    for (const row of page.objects) {
      const object = await bucket.get(row.key);
      if (object) shares.push(visible(await object.json<Grant>()));
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return shares.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
