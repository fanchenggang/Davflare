import { readWorkspace } from "./api/workspace";
import { requestAction } from "./actions/jobs";
import type { Env, Handler, RequestContext } from "../worker/http";
import { StorageError, storageContext } from "./_storage";
import { onRequestPost as bookmarksOnPost } from "./api/bookmarks";
import { authorizeApiKey } from "./api/_apikey";
import { featureDisabledResponse, loadFeatureFlags } from "./_flags";
import { onRequestPost as copyOnPost } from "./api/copy";
import { onRequestDelete as deleteOnDelete } from "./api/delete";
import { onRequestGet as archiveOnGet } from "./api/archive";
import { onRequestGet as downloadOnGet } from "./api/download";
import { onRequestGet as listOnGet } from "./api/list";
import { onRequestPost as mkdirOnPost } from "./api/mkdir";
import { onRequestPost as renameOnPost } from "./api/rename";
import { onRequestGet as searchOnGet } from "./api/search";
import {
  onRequestDelete as sharesOnDelete,
  onRequestGet as sharesOnGet,
  onRequestPost as sharesOnPost,
} from "./api/shares";
import {
  onRequestDelete as trashOnDelete,
  onRequestGet as trashOnGet,
  onRequestPost as trashOnPost,
} from "./api/trash";
import {
  onRequestDelete as sitesOnDelete,
  onRequestGet as sitesOnGet,
  onRequestPost as sitesOnPost,
} from "./api/sites";
import {
  onRequestDelete as imagesOnDelete,
  onRequestGet as imagesOnGet,
  onRequestPost as imagesOnPost,
} from "./api/images";
import { onRequestGet as statOnGet } from "./api/stat";
import {
  onRequestDelete as uploadOnDelete,
  onRequestPost as uploadOnPost,
  onRequestPut as uploadOnPut,
} from "./api/upload";
import {
  dispatchMcpRequest,
  parseJsonRpcBody,
  rpcResult,
  toolError,
  type JsonRpcResponse,
  type ToolCallApis,
} from "./_mcp";

interface McpEnv {
  MCP_WORKSPACE?: string;
  WEBDAV_USERNAME?: string;
  BUCKET: R2Bucket;
}

type McpContext = RequestContext<McpEnv>;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, X-Api-Key, Accept, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS)) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(body: unknown, status = 200) {
  return withCors(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    })
  );
}

function rpcResponse(body: JsonRpcResponse, status = 200) {
  return jsonResponse(body, status);
}

function cloneApiRequest(
  original: Request,
  method: string,
  url: URL,
  init?: { body?: BodyInit; headers?: Record<string, string> }
) {
  // 以普通对象透传头部：Headers 实例在部分运行时（jsdom）会被特殊过滤，
  // 记录初始化语义在 undici/Workers 之间一致，且覆盖写入更可控。
  const headers: Record<string, string> = {};
  original.headers.forEach((value, key) => {
    if (key === "content-length") return;
    headers[key.toLowerCase()] = value;
  });
  if (init?.headers) {
    for (const [key, value] of Object.entries(init.headers)) {
      headers[key.toLowerCase()] = value;
    }
  }
  const hasBody = init?.body !== undefined && method !== "GET" && method !== "HEAD";
  if (!hasBody) delete headers["content-type"];
  if (hasBody && ArrayBuffer.isView(init!.body)) headers["content-length"] = String(init!.body.byteLength);
  return new Request(url.toString(), {
    method,
    headers,
    body: hasBody ? init!.body : undefined,
  });
}

function withRequest<T extends { BUCKET: R2Bucket }>(
  context: McpContext,
  request: Request
): RequestContext<T> {
  // MCP 流程已通过 API key 鉴权；shares/sites/trash handler 的 Basic 凭据字段在
  // 该分支下仅用于"是否同时允许会话"的判定，缺失时安全跳过。
  return { ...context, request } as RequestContext<T>;
}

function makeApis(context: McpContext, restricted: boolean): ToolCallApis {
  const origin = new URL(context.request.url).origin;
  return {
    async bookmarks(args) {
      const request = cloneApiRequest(context.request, "POST", new URL("/api/bookmarks", origin), {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      return bookmarksOnPost(withRequest(context, request));
    },
    async list({ path, limit, cursor }) {
      const url = new URL("/api/list", origin);
      url.searchParams.set("path", path);
      if (limit !== undefined) url.searchParams.set("limit", String(limit));
      if (cursor) url.searchParams.set("cursor", cursor);
      const request = cloneApiRequest(context.request, "GET", url);
      return listOnGet(withRequest(context, request));
    },
    async upload({ path, name, body, overwrite }) {
      const url = new URL("/api/upload", origin);
      url.searchParams.set("path", path);
      if (overwrite) url.searchParams.set("overwrite", "1");
      const request = cloneApiRequest(context.request, "POST", url, {
        body: body as unknown as BodyInit,
        headers: {
          "Content-Type": "application/octet-stream",
          "X-File-Name": name,
        },
      });
      return uploadOnPost(withRequest(context, request));
    },
    async download({ path }) {
      const url = new URL("/api/download", origin);
      url.searchParams.set("path", path);
      const request = cloneApiRequest(context.request, "GET", url);
      return downloadOnGet(withRequest(context, request));
    },
    async zip({ path }) {
      const url = new URL("/api/archive", origin);
      url.searchParams.set("path", path);
      const request = cloneApiRequest(context.request, "GET", url);
      return archiveOnGet(withRequest(context, request));
    },
    async mkdir({ path }) {
      const url = new URL("/api/mkdir", origin);
      const request = cloneApiRequest(context.request, "POST", url, {
        body: JSON.stringify({ path }),
        headers: { "Content-Type": "application/json" },
      });
      return mkdirOnPost(withRequest(context, request));
    },
    async delete({ path, hard }) {
      const url = new URL("/api/delete", origin);
      url.searchParams.set("path", path);
      if (hard === true) {
        url.searchParams.set("soft", "0");
      } else {
        url.searchParams.set("soft", "1");
      }
      const request = cloneApiRequest(context.request, "DELETE", url);
      return deleteOnDelete(withRequest(context, request));
    },
    async search({ query, limit, cursor, scope, library }) {
      // Global labels and bookmark libraries are outside directory-scoped grants.
      if (restricted && scope === "marks") return new Response("Workspace access denied", { status: 403 });
      if (restricted) scope = undefined;
      const extras: Record<string, unknown> = {};
      const maximum = Math.min(100, Math.max(1, Math.floor(limit ?? 25)));
      if (scope && context.env.MCP_WORKSPACE === "1" && !cursor) {
        const data = await readWorkspace(context.env.BUCKET);
        const match = (value: string) => value.toLowerCase().includes(query.toLowerCase());
        extras.marks = data.marks.filter((m) => match(m.key) || match(m.tags || "")).slice(0, maximum);
        extras.folders = data.folders.filter((f) => match(f.name) || match(f.query)).slice(0, maximum);
      }
      if (scope === "marks")
        return extras.marks
          ? Response.json(extras)
          : new Response("Workspace access disabled or invalid cursor", { status: 403 });
      if (scope === "all" && !cursor) {
        const bookmarkRequest = cloneApiRequest(
          context.request,
          "POST",
          new URL("/api/bookmarks", origin),
          {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "search", query, library, limit: maximum }),
          }
        );
        const result = await bookmarksOnPost(withRequest(context, bookmarkRequest));
        if (result.ok) extras.bookmarks = await result.json();
        else extras.bookmarksError = result.status;
      }
      const url = new URL("/api/search", origin);
      url.searchParams.set("q", query);
      if (limit !== undefined) url.searchParams.set("limit", String(limit));
      if (cursor) url.searchParams.set("cursor", cursor);
      const request = cloneApiRequest(context.request, "GET", url);
      const files = await searchOnGet(withRequest(context, request));
      return scope && files.ok ? Response.json({ ...(await files.json<object>()), ...extras }) : files;
    },
    async move({ from, to, overwrite }) {
      const url = new URL("/api/rename", origin);
      const request = cloneApiRequest(context.request, "POST", url, {
        body: JSON.stringify({ from, to, overwrite: overwrite === true }),
        headers: { "Content-Type": "application/json" },
      });
      return renameOnPost(withRequest(context, request));
    },
    async copy({ from, to, overwrite }) {
      const url = new URL("/api/copy", origin);
      const request = cloneApiRequest(context.request, "POST", url, {
        body: JSON.stringify({ from, to, overwrite: overwrite === true }),
        headers: { "Content-Type": "application/json" },
      });
      return copyOnPost(withRequest(context, request));
    },
    async stat({ path }) {
      const url = new URL("/api/stat", origin);
      url.searchParams.set("path", path);
      const request = cloneApiRequest(context.request, "GET", url);
      return statOnGet(withRequest(context, request));
    },
    async downloadRange({ path, offset, length }) {
      const url = new URL("/api/download", origin);
      url.searchParams.set("path", path);
      const request = cloneApiRequest(context.request, "GET", url, {
        headers: { Range: `bytes=${offset}-${offset + length - 1}` },
      });
      return downloadOnGet(withRequest(context, request));
    },
    async uploadStart({ key }) {
      const url = new URL("/api/upload", origin);
      url.searchParams.set("uploads", "");
      url.searchParams.set("path", key);
      const request = cloneApiRequest(context.request, "POST", url);
      return uploadOnPost(withRequest(context, request));
    },
    async uploadPart({ key, uploadId, partNumber, body }) {
      const url = new URL("/api/upload", origin);
      url.searchParams.set("path", key);
      url.searchParams.set("uploadId", uploadId);
      url.searchParams.set("partNumber", String(partNumber));
      const request = cloneApiRequest(context.request, "PUT", url, {
        body: body as unknown as BodyInit,
        headers: { "Content-Type": "application/octet-stream" },
      });
      return uploadOnPut(withRequest(context, request));
    },
    async uploadComplete({ key, uploadId, parts }) {
      const url = new URL("/api/upload", origin);
      url.searchParams.set("path", key);
      url.searchParams.set("uploadId", uploadId);
      const request = cloneApiRequest(context.request, "POST", url, {
        body: JSON.stringify({ parts }),
        headers: { "Content-Type": "application/json" },
      });
      return uploadOnPost(withRequest(context, request));
    },
    async uploadAbort({ key, uploadId }) {
      const url = new URL("/api/upload", origin);
      url.searchParams.set("path", key);
      url.searchParams.set("uploadId", uploadId);
      const request = cloneApiRequest(context.request, "DELETE", url);
      return uploadOnDelete(withRequest(context, request));
    },
    async shareCreate({ key, extractCode, expiresInHours }) {
      const url = new URL("/api/shares", origin);
      const body: Record<string, unknown> = { key };
      if (extractCode) body.extractCode = extractCode;
      if (expiresInHours !== undefined) body.expiresInHours = expiresInHours;
      const request = cloneApiRequest(context.request, "POST", url, {
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
      });
      return sharesOnPost(withRequest(context, request));
    },
    async shareList() {
      const url = new URL("/api/shares", origin);
      const request = cloneApiRequest(context.request, "GET", url);
      return sharesOnGet(withRequest(context, request));
    },
    async shareRevoke({ token }) {
      const url = new URL("/api/shares", origin);
      url.searchParams.set("token", token);
      const request = cloneApiRequest(context.request, "DELETE", url);
      return sharesOnDelete(withRequest(context, request));
    },
    async trashList() {
      const url = new URL("/api/trash", origin);
      const request = cloneApiRequest(context.request, "GET", url);
      return trashOnGet(withRequest(context, request));
    },
    async trashRestore({ trashKeys }) {
      const url = new URL("/api/trash", origin);
      url.searchParams.set("action", "restore");
      const request = cloneApiRequest(context.request, "POST", url, {
        body: JSON.stringify({ trashKeys }),
        headers: { "Content-Type": "application/json" },
      });
      return trashOnPost(withRequest(context, request));
    },
    async trashEmpty({ trashKeys, all }) {
      const url = new URL("/api/trash", origin);
      const body: Record<string, unknown> = {};
      if (all) body.all = true;
      if (trashKeys) body.trashKeys = trashKeys;
      const request = cloneApiRequest(context.request, "DELETE", url, {
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
      });
      return trashOnDelete(withRequest(context, request));
    },
    async sitesList({ withStats }) {
      const url = new URL("/api/sites", origin);
      if (withStats) url.searchParams.set("stats", "1");
      const request = cloneApiRequest(context.request, "GET", url);
      return sitesOnGet(withRequest(context, request));
    },
    async sitesConfig({ slug, spa }) {
      const url = new URL("/api/sites", origin);
      const request = cloneApiRequest(context.request, "POST", url, {
        body: JSON.stringify({ slug, spa }),
        headers: { "Content-Type": "application/json" },
      });
      return sitesOnPost(withRequest(context, request));
    },
    async sitesDelete({ slug, purge }) {
      const url = new URL("/api/sites", origin);
      url.searchParams.set("slug", slug);
      if (purge) url.searchParams.set("purge", "1");
      const request = cloneApiRequest(context.request, "DELETE", url);
      return sitesOnDelete(withRequest(context, request));
    },
    async sitesEnabled() {
      const flags = await loadFeatureFlags(context.env.BUCKET);
      return flags.sites;
    },
    async imageList() {
      const url = new URL("/api/images", origin);
      const request = cloneApiRequest(context.request, "GET", url);
      return imagesOnGet(withRequest(context, request));
    },
    async imageUpload({ name, body, contentType }) {
      const url = new URL("/api/images", origin);
      const headers: Record<string, string> = {
        "Content-Type": contentType || "application/octet-stream",
        "X-File-Name": name,
      };
      const request = cloneApiRequest(context.request, "POST", url, {
        body: body as unknown as BodyInit,
        headers,
      });
      return imagesOnPost(withRequest(context, request));
    },
    async imageDelete({ id }) {
      const url = new URL("/api/images", origin);
      url.searchParams.set("id", id);
      const request = cloneApiRequest(context.request, "DELETE", url);
      return imagesOnDelete(withRequest(context, request));
    },
    async imageHostEnabled() {
      const flags = await loadFeatureFlags(context.env.BUCKET);
      return flags.imageHost;
    },
  };
}

export const onRequest: Handler<McpEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  const flags = await loadFeatureFlags(env.BUCKET);
  if (!flags.mcp || !flags.apiKey) {
    return featureDisabledResponse();
  }
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }

  if (method !== "POST") {
    return withCors(
      new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "POST, OPTIONS", "Content-Type": "text/plain; charset=utf-8" },
      })
    );
  }

  const auth = await authorizeApiKey(request, env.BUCKET, "policy-aware", env.WEBDAV_USERNAME);
  if (auth instanceof Response) return withCors(auth);

  const raw = await request.text();
  const parsed = parseJsonRpcBody(raw);
  if (!parsed.ok) return rpcResponse(parsed.body);

  const apis = makeApis(context, !!auth.policy);
  apis.workspace = (input) => requestAction(context as RequestContext<Env>, auth, input);
  if (auth.policy) {
    const { permissions, confirm } = auth.policy;
    apis.availableTools = ["workspace"];
    if (permissions.includes("read")) apis.availableTools.push("list", "search", "stat");
    if (!confirm) {
      if (permissions.includes("read")) apis.availableTools.push("download");
      if (permissions.includes("modify")) apis.availableTools.push("move");
      if (permissions.includes("delete")) apis.availableTools.push("delete");
      if (permissions.includes("upload")) apis.availableTools.push("mkdir", "upload");
      if (permissions.includes("read") && permissions.includes("upload")) apis.availableTools.push("copy");
    }
  }
  const result = await dispatchMcpRequest(parsed.rpc, apis).catch((error) => {
    if (!(error instanceof StorageError)) throw error;
    return { kind: "rpc" as const, body: rpcResult(parsed.rpc.id ?? null, toolError(error.message)) };
  });
  if (result.kind === "accepted") {
    return new Response(null, { status: 202, headers: CORS });
  }
  return rpcResponse(result.body);
};
