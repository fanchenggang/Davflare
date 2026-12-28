import { isInternalKey, isCollectionObject, sha256Hex } from "./api/_apikey";

export async function versionPrefix(key: string) {
  return "versions/" + (await sha256Hex(key)) + "/";
}

// The quota wrapper already holds the per-key reservation here. Fail closed
// when a configured archive cannot take the preimage.
export async function snapshot(
  bucket: R2Bucket,
  archive: R2Bucket | undefined,
  previous: R2Object | null
) {
  if (!archive || !previous || isInternalKey(previous.key) || isCollectionObject(previous))
    return;
  if (archive === bucket) throw new Error("HISTORY must be a separate private bucket");
  const source = await bucket.get(previous.key, { onlyIf: { etagMatches: previous.etag } });
  if (!source || !("body" in source) || !source.body)
    throw new Error("Version changed while archiving");
  const id = String(9999999999999 - Date.now()) + "-" + crypto.randomUUID();
  await archive.put((await versionPrefix(previous.key)) + id, source.body, {
    httpMetadata: source.httpMetadata,
    customMetadata: source.customMetadata,
  });
}
