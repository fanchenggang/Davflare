import type { Handler } from "../../worker/http";
import { loadFeatureFlags } from "../_flags";
import {
  conflict,
  currentLibrary,
  listLibraries,
  newId,
  owner,
  prefix,
  validId,
  writeLibrary,
  type IconEnv,
  type StoredLibrary,
} from "../_iconLibraries";
import { jsonResponse, textResponse } from "./_apikey";

const listLinks = owner(async ({ request, env }) => {
  const libraries = await listLibraries(env.BUCKET, new URL(request.url).origin);
  return jsonResponse({
    links: libraries
      .filter((library) => library.url)
      .map(({ id, name, url, etag }) => ({ libraryId: id, name, url, etag })),
  });
});

export const onRequestGet: Handler<IconEnv> = async (context) => {
  const { request, env } = context;
  const key = new URL(request.url).searchParams.get("id");
  if (key === null) return listLinks(context);
  const [id, token, extra] = key.split(".");
  if (
    extra !== undefined ||
    !validId.test(id) ||
    !validId.test(token) ||
    !(await loadFeatureFlags(env.BUCKET)).imageHost
  )
    return textResponse("Not Found", 404);
  const item = await env.BUCKET.get(prefix + id);
  const record = await item?.json<StoredLibrary | null>();
  if (!record?.published || record.published.token !== token) return textResponse("Not Found", 404);
  const response = jsonResponse(record.published.snapshot);
  response.headers.set("Cache-Control", "no-store");
  return response;
};

// Publish only the saved revision, never an independent copy supplied by the caller.
export const onRequestPost = owner(async ({ request, env }) => {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const current = await currentLibrary(request, env.BUCKET, id);
  if (!current) return conflict();
  const { draft, published } = current.record;
  return writeLibrary(
    env.BUCKET,
    url.origin,
    id,
    {
      draft,
      published: { token: published?.token ?? newId(), snapshot: draft },
    },
    current.etag,
  );
});

export const onRequestDelete = owner(async ({ request, env }) => {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const current = await currentLibrary(request, env.BUCKET, id);
  if (!current?.record.published) return conflict();
  return writeLibrary(env.BUCKET, url.origin, id, { draft: current.record.draft }, current.etag);
});
