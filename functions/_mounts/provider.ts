import { DOMParser } from "@xmldom/xmldom";
import type { Entry, Listing } from "../../shared/mounts";
import { utf8ToBase64 } from "../api/_apikey";
import { contentDisposition } from "../api/_disposition";
import { isInlineSafeMedia } from "../_contentType";
import { bindings, cleanPath, credentials, endpoint, MountError, MountEnv, Stored } from "./store";

const PAGE = 200;
const MAX_LIST_BYTES = 4 * 1024 * 1024;
const types: Record<string, string> = {
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm",
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  txt: "text/plain",
  apk: "application/vnd.android.package-archive",
};

function mime(name: string, raw?: string | null) {
  const type = raw?.split(";")[0].trim().toLowerCase();
  if (type && type !== "application/octet-stream" && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(type)) return type;
  const ext = name.split(".").pop()!.toLowerCase();
  return Object.prototype.hasOwnProperty.call(types, ext) ? types[ext] : "application/octet-stream";
}

function upstreamError(status: number): never {
  if (status === 401 || status === 403) throw new MountError(502, "UPSTREAM_AUTH");
  if (status === 404) throw new MountError(404, "NOT_FOUND");
  if (status === 429) throw new MountError(429, "RATE_LIMIT");
  throw new MountError(502, "UPSTREAM_ERROR");
}

export async function boundedText(response: Response, max = MAX_LIST_BYTES) {
  const reader = response.body?.getReader();
  if (!reader) throw new MountError(502, "BAD_RESPONSE");
  const decoder = new TextDecoder();
  let text = "",
    bytes = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) return text + decoder.decode();
    bytes += part.value.length;
    if (bytes > max) {
      await reader.cancel();
      throw new MountError(413, "TOO_LARGE");
    }
    text += decoder.decode(part.value, { stream: true });
  }
}

function pathOf(url: URL) {
  return url.pathname
    .replace(/\/+$/, "")
    .split("/")
    .map((segment) => {
      const name = decodeURIComponent(segment);
      if (name.includes("/") || name.includes("\\")) throw new MountError(502, "BAD_RESPONSE");
      return name;
    })
    .join("/");
}

export function parseDav(xml: string, url: URL) {
  const bad = new MountError(502, "BAD_RESPONSE");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw bad;
  const fail = () => {
    throw bad;
  };
  const document = new DOMParser({
    errorHandler: { error: fail, fatalError: fail, warning: fail },
  }).parseFromString(xml, "application/xml");
  if (document.documentElement?.localName !== "multistatus") throw bad;
  const expected = pathOf(url);
  const items: Entry[] = [];
  let self: Entry | undefined;
  for (const row of Array.from(document.getElementsByTagNameNS("DAV:", "response"))) {
    const href = row.getElementsByTagNameNS("DAV:", "href")[0]?.textContent;
    if (!href) throw bad;
    const resource = new URL(href, url);
    if (resource.origin !== url.origin || resource.search || resource.hash) throw bad;
    const key = pathOf(resource);
    if (key !== expected && !key.startsWith(expected + "/")) throw bad;
    const name = key.split("/").pop() || "/";
    if (key !== expected && (key.slice(expected.length + 1).includes("/") || name === "_$flaredrive$"))
      continue;
    const props = Array.from(row.getElementsByTagNameNS("DAV:", "propstat")).filter((p) =>
      /\s200(?:\s|$)/.test(p.getElementsByTagNameNS("DAV:", "status")[0]?.textContent || ""),
    );
    if (!props.length) continue;
    const find = (local: string) =>
      props.map((p) => p.getElementsByTagNameNS("DAV:", local)[0]).find(Boolean);
    const size = find("getcontentlength")?.textContent;
    const entry: Entry = {
      name,
      isDir: !!find("collection") || resource.pathname.endsWith("/"),
      size: size && /^\d+$/.test(size) ? Number(size) : null,
      contentType: mime(name, find("getcontenttype")?.textContent),
      modified: find("getlastmodified")?.textContent || undefined,
    };
    if (key === expected) self = entry;
    else {
      cleanPath(name, false);
      items.push(entry);
    }
  }
  if (!self) throw bad;
  return { self, items };
}

function validateEntry(item: Entry): Entry {
  if (
    !item ||
    typeof item.name !== "string" ||
    item.name.includes("/") ||
    typeof item.isDir !== "boolean" ||
    typeof item.contentType !== "string" ||
    !(item.size === null || (Number.isSafeInteger(item.size) && item.size >= 0))
  )
    throw new MountError(502, "BAD_RESPONSE");
  return {
    name: cleanPath(item.name, false),
    size: item.size,
    isDir: item.isDir,
    contentType: mime(item.name, item.contentType),
  };
}

export interface Provider {
  stat(path: string): Promise<Entry>;
  list(path: string, cursor?: string): Promise<Listing>;
  read(path: string, headers: Headers): Promise<Response>;
}

export async function provider(env: MountEnv, mount: Stored, origin: string): Promise<Provider> {
  const full = (path: string) => [cleanPath(mount.root), cleanPath(path)].filter(Boolean).join("/");
  if (mount.kind === "worker") {
    if (!bindings(env).includes(mount.binding)) throw new MountError(503, "BINDING_MISSING");
    const worker = (env as unknown as Record<string, Fetcher>)[mount.binding];
    const call = async (
      op: "list" | "stat" | "content",
      path: string,
      cursor = "",
      headers = new Headers(),
    ) => {
      const url = new URL("https://mount.invalid/v1/" + op);
      url.searchParams.set("path", full(path));
      url.searchParams.set("profile", mount.profile);
      if (cursor) url.searchParams.set("cursor", cursor);
      const res = await worker.fetch(new Request(url, { headers, redirect: "manual" }));
      if (!res.ok && res.status !== 416) upstreamError(res.status);
      return res;
    };
    return {
      stat: async (path) => validateEntry(JSON.parse(await boundedText(await call("stat", path)))),
      list: async (path, cursor) => {
        const page = JSON.parse(await boundedText(await call("list", path, cursor)));
        if (
          !Array.isArray(page.items) ||
          page.items.length > PAGE ||
          (page.nextCursor != null &&
            (typeof page.nextCursor !== "string" || page.nextCursor.length > 2048))
        )
          throw new MountError(502, "BAD_RESPONSE");
        return { items: page.items.map(validateEntry), nextCursor: page.nextCursor || undefined };
      },
      read: (path, headers) => call("content", path, "", headers),
    };
  }

  const base = endpoint(mount.endpoint, origin);
  const login = await credentials(env, mount);
  const auth = "Basic " + utf8ToBase64(login.username + ":" + login.password);
  const address = (path: string) =>
    new URL(base + "/" + full(path).split("/").map(encodeURIComponent).join("/"));
  async function query(path: string, list: boolean) {
    const url = address(path);
    if (list && !url.pathname.endsWith("/")) url.pathname += "/";
    const response = await fetch(url, {
      method: "PROPFIND",
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: auth, Depth: list ? "1" : "0", "Content-Type": "application/xml" },
      body: '<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getcontenttype/><d:getlastmodified/></d:prop></d:propfind>',
    });
    if (response.status !== 207) upstreamError(response.status);
    return parseDav(await boundedText(response), url);
  }
  return {
    stat: async (path) => (await query(path, false)).self,
    list: async (path, cursor) => {
      const { self, items } = await query(path, true);
      if (!self.isDir) throw new MountError(400, "NOT_DIRECTORY");
      const start = Number(cursor || 0);
      if (!Number.isSafeInteger(start) || start < 0) throw new MountError(400, "INVALID_PATH");
      items.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
      return {
        items: items.slice(start, start + PAGE),
        nextCursor: start + PAGE < items.length ? String(start + PAGE) : undefined,
      };
    },
    read: (path, headers) => {
      headers.set("Authorization", auth);
      return fetch(address(path), { headers, redirect: "manual" });
    },
  };
}

export async function content(
  source: Provider,
  path: string,
  entry: Entry,
  request: Request,
  download: boolean,
) {
  if (entry.isDir) throw new MountError(400, "NOT_FILE");
  const headers = new Headers({
    "Content-Type": entry.contentType,
    "Content-Disposition": contentDisposition(
      entry.name,
      !download && (isInlineSafeMedia(entry.contentType) || entry.contentType === "text/plain")
        ? "inline"
        : "attachment",
    ),
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "sandbox",
    "X-Content-Type-Options": "nosniff",
  });
  if (request.method === "HEAD") {
    if (entry.size !== null) headers.set("Content-Length", String(entry.size));
    return new Response(null, { headers });
  }
  const outgoing = new Headers({ "Accept-Encoding": "identity" });
  const range = request.headers.get("Range");
  if (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
    outgoing.set("Range", range);
    const validator = request.headers.get("If-Range");
    if (validator) outgoing.set("If-Range", validator);
  }
  const res = await source.read(path, outgoing);
  const cr = res.headers.get("Content-Range");
  if (res.status === 416) {
    if (cr && /^bytes \*\/\d+$/.test(cr)) headers.set("Content-Range", cr);
    return new Response(null, { status: 416, headers });
  }
  if (res.status !== 200 && res.status !== 206) upstreamError(res.status);
  if (res.status === 206) {
    if (!outgoing.has("Range") || !cr || !/^bytes \d+-\d+\/\d+$/.test(cr))
      throw new MountError(502, "BAD_RESPONSE");
    headers.set("Content-Range", cr);
  }
  for (const key of ["Content-Length", "Accept-Ranges", "ETag", "Last-Modified"]) {
    const value = res.headers.get(key);
    if (value) headers.set(key, value);
  }
  return new Response(res.body, { headers, status: res.status });
}
