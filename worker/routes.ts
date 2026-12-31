import { onRequest as collections } from "../functions/api/collections";
import { showcase } from "../functions/collections/visitor";
import * as actions from "../functions/api/actions";
import * as archive from "../functions/api/archive";
import * as backup from "../functions/api/backup";
import * as bookmarkDelta from "../functions/api/bookmark-delta";
import * as bookmarks from "../functions/api/bookmarks";
import * as catalog from "../functions/api/catalog";
import * as collects from "../functions/api/collects";
import * as config from "../functions/api/config";
import * as copy from "../functions/api/copy";
import * as counts from "../functions/api/counts";
import * as remove from "../functions/api/delete";
import * as download from "../functions/api/download";
import * as history from "../functions/api/history";
import * as imageReview from "../functions/api/image-review";
import * as iconSubscriptions from "../functions/api/icon-subscriptions";
import * as iconLibraries from "../functions/api/icon-libraries";
import * as images from "../functions/api/images";
import * as keys from "../functions/api/keys";
import * as list from "../functions/api/list";
import * as mkdir from "../functions/api/mkdir";
import * as rename from "../functions/api/rename";
import * as search from "../functions/api/search";
import * as session from "../functions/api/session";
import * as setup from "../functions/api/setup";
import * as shares from "../functions/api/shares";
import * as sites from "../functions/api/sites";
import * as sponsor from "../functions/api/sponsor";
import * as stat from "../functions/api/stat";
import * as storage from "../functions/api/storage";
import * as trash from "../functions/api/trash";
import * as workspace from "../functions/api/workspace";
import * as upload from "../functions/api/upload";
import { onRequest as mounts } from "../functions/api/mounts/[[path]]";
import { onRequest as collect } from "../functions/collect/[[token]]";
import * as share from "../functions/share/[[token]]";
import { onRequest as webdav } from "../functions/webdav/protocol";
import { onRequest as mcp } from "../functions/mcp";
import { isDriveWebDavPath, isDriveMcpPath } from "../functions/_flags";
import type { Assets, Env, Handler, RequestContext } from "./http";

type Methods = Record<string, Handler<Env>>;

// A wildcard delegates method checks to the protocol handler itself.
export const routes: ReadonlyMap<string, Methods> = new Map<string, Methods>([
  ["/api/actions", { POST: actions.onRequestPost }],
  ["/api/collections", { "*": collections }],
  ["/api/collection-shares", { "*": collections }],
  ["/api/archive", { POST: archive.onRequestPost, GET: archive.onRequestGet }],
  ["/api/backup", { POST: backup.onRequestPost }],
  ["/api/bookmark-delta", { POST: bookmarkDelta.onRequestPost }],
  ["/api/bookmarks", { POST: bookmarks.onRequestPost }],
  ["/api/catalog", { GET: catalog.onRequestGet }],
  ["/api/collects", { GET: collects.onRequestGet, POST: collects.onRequestPost, PATCH: collects.onRequestPatch, DELETE: collects.onRequestDelete }],
  ["/api/config", { GET: config.onRequestGet, PATCH: config.onRequestPatch, PUT: config.onRequestPut }],
  ["/api/copy", { POST: copy.onRequestPost }],
  ["/api/counts", { POST: counts.onRequestPost }],
  ["/api/delete", { DELETE: remove.onRequestDelete }],
  ["/api/download", { GET: download.onRequestGet }],
  ["/api/history", { "*": history.onRequest }],
  ["/api/image-review", { "*": imageReview.onRequest }],
  ["/api/icon-subscriptions", { GET: iconSubscriptions.onRequestGet, POST: iconSubscriptions.onRequestPost, DELETE: iconSubscriptions.onRequestDelete }],
  ["/api/icon-libraries", { GET: iconLibraries.onRequestGet, POST: iconLibraries.onRequestPost, DELETE: iconLibraries.onRequestDelete }],
  ["/api/images", { GET: images.onRequestGet, POST: images.onRequestPost, PATCH: images.onRequestPatch, DELETE: images.onRequestDelete }],
  ["/api/keys", { GET: keys.onRequestGet, POST: keys.onRequestPost, DELETE: keys.onRequestDelete }],
  ["/api/list", { GET: list.onRequestGet }],
  ["/api/mkdir", { POST: mkdir.onRequestPost }],
  ["/api/rename", { POST: rename.onRequestPost }],
  ["/api/search", { GET: search.onRequestGet }],
  ["/api/session", { "*": session.onRequest }],
  ["/api/setup", { GET: setup.onRequestGet }],
  ["/api/shares", { GET: shares.onRequestGet, POST: shares.onRequestPost, DELETE: shares.onRequestDelete, PATCH: shares.onRequestPatch }],
  ["/api/sites", { GET: sites.onRequestGet, POST: sites.onRequestPost, DELETE: sites.onRequestDelete }],
  ["/api/sponsor", { "*": sponsor.onRequest }],
  ["/api/stat", { GET: stat.onRequestGet }],
  ["/api/storage", { "*": storage.onRequest }],
  ["/api/trash", { GET: trash.onRequestGet, POST: trash.onRequestPost, DELETE: trash.onRequestDelete }],
  ["/api/workspace", { "*": workspace.onRequest }],
  ["/api/upload", { POST: upload.onRequestPost, PUT: upload.onRequestPut, DELETE: upload.onRequestDelete }],
  ["/mcp", { "*": mcp }],
]);

const shareMethods: Methods = {
  GET: share.onRequestGet, HEAD: share.onRequestHead, POST: share.onRequestPost,
};

function invoke(methods: Methods, ctx: RequestContext<Env>) {
  const method = ctx.request.method;
  const handler = Object.prototype.hasOwnProperty.call(methods, method) ? methods[method] : methods["*"];
  if (handler) return handler(ctx);
  return new Response("Method Not Allowed", {
    status: 405, headers: { Allow: Object.keys(methods).join(", ") },
  });
}

export async function dispatch(
  request: Request, env: Env, data: RequestContext<Env>["data"], assets: Assets
): Promise<Response> {
  const { pathname } = new URL(request.url);
  const ctx: RequestContext<Env> = { request, env, data, params: {} };
  // DAV parses the original encoded pathname exactly once, including trailing slashes.
  if (isDriveWebDavPath(pathname)) return webdav(ctx);
  const path = pathname.replace(/\/$/, "");
  const methods = routes.get(path);
  if (methods) return invoke(methods, ctx);
  if (path === "/api/mounts" || path.startsWith("/api/mounts/")) return mounts(ctx);

  if (path === "/showcase" || path.startsWith("/showcase/")) return showcase(ctx);
  const tokenPath = /^\/(share|collect)(?:\/(.*))?$/.exec(path);
  if (tokenPath) {
    const segments = tokenPath[2]?.split("/") ?? [];
    try {
      ctx.params.token = segments.map(decodeURIComponent);
    } catch {
      return new Response("Invalid path", { status: 400 });
    }
    return tokenPath[1] === "share" ? invoke(shareMethods, ctx) : collect(ctx);
  }
  // Reserved endpoints must never return the UI, including Pages' automatic SPA fallback.
  if (path === "/api" || path.startsWith("/api/") || isDriveMcpPath(path)) {
    return new Response("Not Found", { status: 404 });
  }
  return assets(request);
}
