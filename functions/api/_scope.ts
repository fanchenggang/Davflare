import type { KeyPolicy } from "../../shared/keyPolicy";

// Constrain R2 enumeration as well as returned rows. Opaque provider cursors
// may contain a last-seen object name, so never obtain one outside a grant.
export async function listMetadata(
  bucket: R2Bucket,
  policy: KeyPolicy | undefined,
  requested: string,
  limit: number,
  cursor?: string,
) {
  const list = (prefix: string, limit: number, cursor?: string) =>
    bucket.list({
      prefix,
      limit,
      cursor,
      include: ["httpMetadata", "customMetadata"],
    });
  if (!policy || policy.directories === "all") return list(requested, limit, cursor);
  const roots = [...new Set(policy.directories.map((root) => root + "/"))].sort();
  const prefixes = roots
    .filter((root, i) => !roots.slice(0, i).some((parent) => root.startsWith(parent)))
    .flatMap((root) =>
      requested.startsWith(root) ? [requested] : root.startsWith(requested) ? [root] : [],
    );
  const match = cursor?.match(/^(\d+):(.*)$/);
  let index = match ? Number(match[1]) : 0;
  let after = match?.[2] || undefined;
  const objects: R2Object[] = [];
  const stop = Math.min(index + 8, prefixes.length);
  for (; index < stop && objects.length < limit; index++) {
    const page = await list(prefixes[index], limit - objects.length, after);
    objects.push(...page.objects);
    if (page.truncated) return { objects, truncated: true as const, cursor: index + ":" + page.cursor };
    after = undefined;
  }
  if (index < prefixes.length) return { objects, truncated: true as const, cursor: index + ":" };
  return { objects, truncated: false as const };
}
