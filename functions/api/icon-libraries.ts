import { parseIconDraft } from "../../shared/iconLibrary";
import {
  conflict,
  currentLibrary,
  listLibraries,
  newId,
  owner,
  prefix,
  writeLibrary,
} from "../_iconLibraries";
import { jsonResponse, textResponse } from "./_apikey";

export const onRequestGet = owner(async ({ request, env }) =>
  jsonResponse({ libraries: await listLibraries(env.BUCKET, new URL(request.url).origin) }),
);

export const onRequestPost = owner(async ({ request, env }) => {
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const current = id === null ? null : await currentLibrary(request, env.BUCKET, id);
  if (id !== null && !current) return conflict();
  const draft = parseIconDraft(await request.json().catch(() => null));
  if (!draft) return textResponse("Bad library", 400);
  if (new TextEncoder().encode(JSON.stringify(draft)).length > 1024 * 1024)
    return textResponse("Library too large", 413);
  if (current?.record.draft.name !== draft.name) {
    const all = await listLibraries(env.BUCKET, url.origin);
    if (all.some((item) => item.id !== id && item.name === draft.name))
      return textResponse("Duplicate name", 409);
  }
  return writeLibrary(
    env.BUCKET,
    url.origin,
    id ?? newId(),
    { ...current?.record, draft },
    current?.etag,
  );
});

export const onRequestDelete = owner(async ({ request, env }) => {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const current = await currentLibrary(request, env.BUCKET, id);
  if (!current) return conflict();
  // R2 delete has no precondition. Invalidate the snapshot first. IDs are never reused.
  const removed = await env.BUCKET.put(prefix + id, "null", { onlyIf: { etagMatches: current.etag } });
  if (!removed) return conflict();
  await env.BUCKET.delete(prefix + id);
  return jsonResponse({ id, deleted: true });
});
