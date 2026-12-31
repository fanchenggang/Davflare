"use strict";

/**
 * Minimal WebDAV client for the Davflare extension.
 *
 * Talks Basic auth to the instance's /webdav endpoint (server-side CORS is
 * open, so page contexts and the service worker can both call it). Error
 * kinds mirror what the instance can actually return:
 *   network        — fetch threw or no instance URL
 *   timeout        — AbortController fired (large library / slow network)
 *   disabled       — webdav feature flag off (404 before auth)
 *   notConfigured  — server lacks WEBDAV_USERNAME/PASSWORD (403)
 *   unauthorized   — wrong credentials (401)
 *   conflict       — If-Match precondition failed (412)
 *   httpNNN        — anything else (callers should surface the status)
 */

var DavflareDav = (function () {
  const codec = globalThis.DavflareBookmarks || require("./bookmarks.js");
  var HTML_PATH = "bookmarks.html";
  var JSON_PATH = "bookmarks.json";
  // Large libraries (900+ bookmarks) can take a while over WebDAV; keep a
  // generous default so genuine slow GETs finish, while still failing loud
  // instead of hanging the MV3 service worker forever (#68 / #69).
  var DEFAULT_TIMEOUT_MS = 45000;

  function mapStatusKind(status) {
    if (!status) return "network";
    if (status === 401) return "unauthorized";
    if (status === 403) return "notConfigured";
    if (status === 412) return "conflict";
    return "http" + status;
  }

  /**
   * @typedef {{method:string, phase:string, status:number, kind:string|null, durationMs:number}} DavDiagnostic
   * @param {{instanceUrl?: string, basePath?: string, username?: string, password?: string,
   *   recoveryUser?: string, fetchImpl?: typeof fetch, timeoutMs?: number,
   *   onDiagnostic?: (event:DavDiagnostic) => void}} [options]
   */
  function createDavClient(options) {
    var opts = options || {};
    if (opts.instanceUrl === "local:") return globalThis.DavflareLocal.createClient();
    var base = String(opts.instanceUrl || "").replace(/\/+$/, "");
    const standalone = base.startsWith("webdav+");
    var root = standalone ? base.slice(7) : base + "/webdav";
    // Relative directory under /webdav holding all bookmark data (issue #54):
    // configurable so test instances and multi-library setups stay isolated.
    var basePath = String(opts.basePath || "").trim().replace(/^\/+|\/+$/g, "");
    if (!basePath) basePath = "bookmarks";
    var dir = root + "/" + basePath + "/";
    var username = String(opts.username || "");
    var password = String(opts.password || "");
    var fetchImpl = opts.fetchImpl || (typeof fetch === "function" ? fetch : null);
    var defaultTimeoutMs =
      typeof opts.timeoutMs === "number" && isFinite(opts.timeoutMs)
        ? opts.timeoutMs
        : DEFAULT_TIMEOUT_MS;

    function authHeader() {
      return "Basic " + btoa(unescape(encodeURIComponent(username + ":" + password)));
    }

    async function request(method, url, extra) {
      if (!opts.onDiagnostic) return send(method, url, extra);
      const start = Date.now();
      const response = await send(method, url, extra);
      // Only allow fixed labels and numeric metrics. Never include the URL,
      // headers, response body, account, ETag or thrown error.
      const phase = url === dir + HTML_PATH ? "html" : url === dir + JSON_PATH ? "metadata" : "other";
      try {
        opts.onDiagnostic({ method, phase, status: response.status, kind: response.kind,
          durationMs: Math.max(0, Date.now() - start) });
      } catch {
        // Observability must not change the outcome of a successful write.
      }
      return response;
    }

    async function send(method, url, extra) {
      extra = extra || {};
      if (!base || !fetchImpl) {
        return { status: 0, ok: false, kind: "network", text: "", etag: null };
      }
      var headers = { Authorization: authHeader() };
      var keys = Object.keys(extra.headers || {});
      for (var i = 0; i < keys.length; i++) headers[keys[i]] = extra.headers[keys[i]];

      var timeoutMs =
        typeof extra.timeoutMs === "number" && isFinite(extra.timeoutMs)
          ? extra.timeoutMs
          : defaultTimeoutMs;
      var controller = null;
      var timer = null;
      try {
        /** @type {RequestInit} */
        var init = {
          method: method,
          headers: headers,
          body: extra.body,
          // Avoid HTTP-cache serving a stale ETag after a 412 (#71). Extension
          // SW fetch can otherwise re-GET an old body+etag and fail If-Match again.
          cache: "no-store",
          ...(extra.delta ? {redirect:"error"} : {}),
          ...(standalone ? {redirect:"error", credentials:"omit"} : {}),
        };
        if (
          timeoutMs > 0 &&
          typeof AbortController === "function"
        ) {
          controller = new AbortController();
          init.signal = controller.signal;
          timer = setTimeout(function () {
            try {
              controller.abort();
            } catch (abortErr) {
              /* ignore */
            }
          }, timeoutMs);
        }
        var res = await fetchImpl(url, init);
        var text = "";
        // 304 has no body; skip reading. GET/PROPFIND otherwise need the payload.
        if (res.status !== 304 && (method === "GET" || method === "PROPFIND" || extra.delta)) {
          if (res.status === 206) {
            // Only a complete representation is safe to merge and write back.
            const range = /^bytes 0-(\d+)\/(\d+)$/i.exec(res.headers.get("content-range") || "");
            if (!range || Number(range[1]) + 1 !== Number(range[2])) {
              throw new Error("Incomplete WebDAV response");
            }
            const bytes = await res.arrayBuffer();
            if (bytes.byteLength !== Number(range[2])) throw new Error("Truncated WebDAV response");
            text = new TextDecoder().decode(bytes);
          } else {
            text = await res.text();
          }
        }
        var etag = null;
        try {
          etag = res.headers.get("etag");
        } catch (err2) {
          etag = null;
        }
        return {
          status: res.status,
          ok: res.status >= 200 && res.status < 300,
          kind: res.ok ? null : mapStatusKind(res.status),
          text: text,
          etag: etag,
          delta: res.headers?.get?.("X-Davflare-Delta") === "1",
        };
      } catch (err) {
        var aborted =
          (err && err.name === "AbortError") ||
          (controller && controller.signal && controller.signal.aborted);
        return {
          status: 0,
          ok: false,
          kind: aborted ? "timeout" : "network",
          text: "",
          etag: null,
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    /** PROPFIND the webdav root; 404 here means the feature flag is off. */
    async function probe() {
      var res = await request("PROPFIND", root + "/", { headers: { Depth: "0" } });
      if (res.ok) return { ok: true };
      if (res.status === 404) return { ok: false, kind: "disabled" };
      var out = { ok: false, kind: res.kind || "network" };
      if (res.status) out.status = res.status;
      return out;
    }

    /**
     * MKCOL the bookmark basePath segment-by-segment (issue #60).
     * Nested paths like a/b/c need parents created first; a single MKCOL
     * of the leaf returns 409 when an intermediate collection is missing.
     * 405 = collection already exists (treated as success).
     */
    async function ensureDir() {
      var parts = basePath.split("/");
      var prefix = "";
      for (var i = 0; i < parts.length; i++) {
        var seg = parts[i];
        if (!seg || seg === "." || seg === "..") {
          return { ok: false, kind: "http400" };
        }
        prefix += seg + "/";
        var res = await request("MKCOL", root + "/" + prefix);
        if (res.status === 0) return { ok: false, kind: res.kind || "network" };
        if (res.ok || res.status === 405) continue;
        if (res.status === 404) return { ok: false, kind: "disabled" };
        return { ok: false, kind: mapStatusKind(res.status), status: res.status };
      }
      return { ok: true };
    }

    /**
     * MKCOL bookmarks/ plus every intermediate folder in fileName
     * (e.g. snapshots/ for snapshots/<id>.html). Server PUT returns 409
     * when a parent collection is missing.
     */
    async function ensureParentDirs(fileName) {
      var mk = await ensureDir();
      if (!mk.ok) return mk;
      var parts = String(fileName || "").split("/");
      if (parts.length < 2) return { ok: true };
      var prefix = "";
      for (var i = 0; i < parts.length - 1; i++) {
        var seg = parts[i];
        if (!seg || seg === "." || seg === "..") {
          return { ok: false, kind: "http400" };
        }
        prefix += seg + "/";
        var res = await request("MKCOL", dir + prefix);
        if (res.status === 0) return { ok: false, kind: res.kind || "network" };
        if (res.ok || res.status === 405) continue;
        if (res.status === 404) return { ok: false, kind: "disabled" };
        return { ok: false, kind: mapStatusKind(res.status), status: res.status };
      }
      return { ok: true };
    }

    /**
     * GET one file under bookmarks/. A 404 is ambiguous (missing file vs
     * feature flag off), so probe the root to disambiguate.
     * Pass options.headers (e.g. If-None-Match) for conditional GET (#69).
     */
    async function getFile(fileName, options) {
      options = options || {};
      var res = await request("GET", dir + fileName, { headers: options.headers || {} });
      if (res.status === 0) return { ok: false, kind: res.kind || "network" };
      if (res.status === 304) {
        return {
          ok: true,
          notModified: true,
          missing: false,
          text: null,
          etag: res.etag || (options.headers && options.headers["If-None-Match"]) || null,
        };
      }
      if (res.status === 404) {
        if (options.optional) return { ok: true, missing: true, text: null, etag: null };
        var probeRes = await probe();
        if (!probeRes.ok) return probeRes;
        return { ok: true, missing: true, text: null, etag: null };
      }
      if (!res.ok) return { ok: false, kind: res.kind, status: res.status };
      return { ok: true, missing: false, text: res.text, etag: res.etag };
    }

    /**
     * Real strong-validator etags only. If-Match: * means "resource must already
     * exist" (RFC 7232) and yields 412 on first create — never treat "*" / junk
     * as a match token (#112).
     */
    function etagForIfMatch(etag) {
      if (etag == null) return null;
      var s = String(etag).trim();
      if (!s || /^W\//i.test(s) || s === "*" || s === '""' || s === "null" || s === "undefined") {
        return null;
      }
      return s;
    }

    /** PUT one file under bookmarks/; sends If-Match when a real etag is given. */
    async function putFile(fileName, body, contentType, etag, { createOnly = false } = {}) {
      var mk = await ensureParentDirs(fileName);
      if (!mk.ok) return mk;
      var headers = { "Content-Type": contentType };
      var match = etagForIfMatch(etag);
      if (createOnly) headers["If-None-Match"] = "*";
      else if (match) headers["If-Match"] = match;
      else if (etag && /^W\//i.test(etag)) return { ok: false, kind: "conflict" };
      var res = await request("PUT", dir + fileName, {
        body: String(body == null ? "" : body),
        headers: headers,
      });
      if (res.status === 0) return { ok: false, kind: res.kind || "network" };
      if (res.status === 412) return { ok: false, kind: "conflict" };
      if (!res.ok) return { ok: false, kind: res.kind, status: res.status };
      return { ok: true, etag: res.etag };
    }

    /** DELETE one file under bookmarks/; a missing file counts as deleted. */
    async function deleteFile(fileName) {
      var res = await request("DELETE", dir + fileName);
      if (res.status === 0) return { ok: false, kind: res.kind || "network" };
      if (res.ok || res.status === 404) return { ok: true };
      return { ok: false, kind: mapStatusKind(res.status), status: res.status };
    }

    // Compressed JSON can have a weak ETag even when the origin has a strong
    // one. Read the full range as for HTML. send() validates every 206 body.
    async function getMetadata(etag) {
      const headers = etag ? { "If-None-Match": etag } : {};
      const res = await request("GET", dir + JSON_PATH, {
        headers: { ...headers, Range: "bytes=0-" },
      });
      if (res.status === 416) return request("GET", dir + JSON_PATH, { headers });
      return res;
    }

    async function digest(value) {
      const bytes = new TextEncoder().encode(JSON.stringify(value));
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
    }
    async function pullDelta(options) {
      const pair = options.pair;
      const rows = options.base?.bookmarks;
      if (
        standalone ||
        pair?.delta !== 1 ||
        !pair.revision ||
        !pair.metadata ||
        pair.html !== options.ifNoneMatch ||
        !Array.isArray(rows) ||
        rows.length > 32768
      )
        return;
      const parts = Array.from({ length: Math.ceil(rows.length / 32) }, (_, i) =>
        rows.slice(i * 32, i * 32 + 32)
      );
      const blocks = await Promise.all(parts.map(digest));
      const response = await request("POST", base + "/api/bookmark-delta", {
        delta: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          library: decodeURIComponent(basePath),
          html: pair.html,
          metadata: pair.metadata,
          blocks,
        }),
      });
      if (response.status !== 200) return;
      const data = JSON.parse(response.text);
      if (data.unchanged === true) return { ok: true, notModified: true, etag: pair.html, pair };
      if (
        !Array.isArray(data.blocks) ||
        data.blocks.length > 1024 ||
        !Array.isArray(data.folders) ||
        !etagForIfMatch(data.pair?.html) ||
        !etagForIfMatch(data.pair?.metadata) ||
        !data.pair.revision
      )
        return;
      const bookmarks = data.blocks.flatMap((part, i) => (part === null ? parts[i] : part));
      if ((await digest([data.folders, bookmarks])) !== data.digest) return;
      const model = codec.normalizeModel({ bookmarks, folders: data.folders });
      if (model.bookmarks.length !== bookmarks.length) return;
      return {
        ok: true,
        missing: false,
        etag: data.pair.html,
        pair: data.pair,
        html: "",
        jsonText: JSON.stringify({ ...model, davflareRevision: data.pair.revision }),
      };
    }

    // Pair travels with the model, including across popup / worker restarts.
    /**
     * Load the bookmark library. Fetches html + json in parallel (#69).
     * options.ifNoneMatch → conditional GET; 304 yields { notModified: true }.
     */
    async function getBookmarks(options) {
      options = options || {};
      if (options.base && options.pair?.delta === 1) {
        try {
          const delta = await pullDelta(options);
          if (delta) return delta;
        } catch { /* Unsupported endpoint, malformed data or a stale base: reload the pair. */ }
      }
      var cond = {};
      if (options.ifNoneMatch) {
        cond["If-None-Match"] = options.ifNoneMatch;
      }
      // Some proxies transform HTML and drop its ETag. A full byte range
      // preserves the origin validator, which must belong to this exact body.
      // Servers ignoring Range return 200. Empty files may return 416.
      var htmlPromise = getFile(HTML_PATH, { headers: { ...cond, Range: "bytes=0-" } })
        .then(function (res) {
          return res.status === 416 ? getFile(HTML_PATH, { headers: cond }) : res;
        });
      const cached = options.pair?.html === options.ifNoneMatch ? options.pair : undefined;
      const metaTag = etagForIfMatch(cached?.metadata);
      const jsonPromise = getMetadata(metaTag);
      let [html, jres] = await Promise.all([htmlPromise, jsonPromise]);
      if (!html.ok) return html;
      if (html.notModified && cached &&
          ((jres.status === 304 && metaTag) || (jres.status === 404 && cached.metadata === null))) {
        return { ok: true, notModified: true, missing: false, html: "",
          etag: html.etag, pair: cached, jsonText: null };
      }
      // A mixed 200/304 needs the other body to validate the revision marker.
      if (jres.status !== 304 && jres.status !== 404 && !jres.ok)
        return { ok: false, kind: jres.kind || "network" };
      if (html.notModified || jres.status === 304) {
        if (!options.ifNoneMatch) return { ok: false, kind: "conflict" };
        return getBookmarks();
      }
      // Only a 404 denotes an absent sidecar. Never turn a 204 or a
      // transformed response into an empty library that can overwrite metadata.
      if (jres.status !== 404 && jres.status !== 200 && jres.status !== 206)
        return { ok: false, kind: "invalidMetadata" };
      var jsonText = jres.status === 404 ? null : jres.text;
      const marker = codec.revisionOf(html.text);
      if (marker && !jsonText) return { ok: false, kind: "conflict" };
      if (jsonText !== null) {
        try {
          const metadata = JSON.parse(jsonText);
          if (!Array.isArray(metadata.bookmarks)) throw Error();
          if (marker && marker !== metadata.davflareRevision)
            return { ok: false, kind: "conflict" };
        } catch {
          return { ok: false, kind: "invalidMetadata" };
        }
      }
      const pair = {
        html: html.etag, revision: marker,
        ...(jres.delta && !standalone ? {delta:1} : {}),
        metadata: jres.status === 404 ? null : etagForIfMatch(jres.etag) || undefined,
      };
      return {
        ok: true,
        missing: Boolean(html.missing),
        html: html.text || "",
        etag: html.etag,
        jsonText: jsonText, pair,
      };
    }

    // Only keep a repair copy after the HTML commit failed to pair with JSON.
    // The Web client uses the current tab. Extension pages and the worker share
    // extension-local storage. No password, session token or auth header is stored.
    const recoveryKey = "davflare.pending." + JSON.stringify([base, basePath, opts.recoveryUser ?? username]);
    const extensionStore = opts.recoveryUser === undefined && globalThis.chrome?.storage?.local;
    async function pendingWrite() {
      try {
        const saved = extensionStore
          ? (await extensionStore.get([recoveryKey]))[recoveryKey]
          : opts.recoveryUser !== undefined && JSON.parse(sessionStorage.getItem(recoveryKey));
        if (saved?.revision && JSON.parse(saved.json).davflareRevision === saved.revision) return saved;
      } catch { /* unavailable storage or malformed local draft */ }
      return null;
    }
    async function rememberPending(saved) {
      try {
        if (extensionStore) await extensionStore.set({ [recoveryKey]: saved });
        else if (opts.recoveryUser !== undefined) sessionStorage.setItem(recoveryKey, JSON.stringify(saved));
        else return false;
        return true;
      } catch { return false; }
    }
    async function forgetPending(saved) {
      if ((await pendingWrite())?.revision !== saved.revision) return;
      if (extensionStore) await extensionStore.remove(recoveryKey);
      else sessionStorage.removeItem(recoveryKey);
    }
    async function retryMetadata(saved) {
      // Read the sidecar first, then validate the paired HTML immediately before
      // the conditional PUT. Never replay an entire stale HTML document.
      const meta = await getMetadata();
      if (!meta.ok && meta.status !== 404) return { ok: false, kind: meta.kind };
      const html = await getFile(HTML_PATH, { headers: { Range: "bytes=0-" } });
      if (!html.ok) return html;
      const marker = codec.revisionOf(html.text);
      if (!marker || marker !== saved.revision || !html.etag ||
          (saved.etag && saved.etag !== html.etag) ||
          JSON.parse(saved.json).davflareRevision !== saved.revision)
        return { ok: false, kind: "conflict" };
      let metaEtag = meta.etag;
      if (meta.text !== saved.json) {
        if (saved.previousMetadata === undefined ||
            (meta.status === 404 ? null : meta.etag || undefined) !== saved.previousMetadata)
          return { ok: false, kind: "conflict" };
        const match = etagForIfMatch(meta.etag);
        if (meta.status !== 404 && !match) return { ok: false, kind: "conflict" };
        const result = await request("PUT", dir + JSON_PATH, {
          body: saved.json,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...(meta.status === 404 ? { "If-None-Match": "*" } : { "If-Match": match }),
          },
        });
        if (!result.ok) return { ok: false, kind: result.kind };
        metaEtag = result.etag;
      }
      const pair = { html: html.etag, metadata: etagForIfMatch(metaEtag) || undefined, revision: saved.revision };
      await forgetPending(saved);
      return { ok: true, etag: html.etag, jsonSaved: true, pair };
    }

    /** Write html (with If-Match when we know the etag), then json best-effort. */
    async function putBookmarks(payload) {
      payload = payload || {};
      const pair = payload.pair;
      const previousMetadata = pair ? pair.metadata : payload.etag ? undefined : null;
      if (typeof payload.json === "string" &&
          ((pair && pair.html !== (payload.etag || null)) ||
           (previousMetadata !== null && !etagForIfMatch(previousMetadata)))) {
        // Legacy cached models lack a metadata validator. Reload before mutating HTML.
        return { ok: false, kind: "conflict" };
      }
      var headers = { "Content-Type": "text/html; charset=utf-8" };
      var match = etagForIfMatch(payload.etag);
      // An existing file already has a parent. Never recreate a deleted
      // directory on an update — the conditional PUT must fail in that case.
      if (match) {
        headers["If-Match"] = match;
      } else {
        var mk = await ensureDir();
        if (!mk.ok) return mk;
        headers["If-None-Match"] = "*";
      }
      var body = String(payload.html || "");
      let json = payload.json;
      let revision;
      if (body.startsWith("<!DOCTYPE NETSCAPE-Bookmark-file-1>") && json) {
        // The background synchronizer journals this exact pair before PUT.
        if (payload.revision && codec.revisionOf(body) === payload.revision &&
            JSON.parse(json).davflareRevision === payload.revision) {
          revision = payload.revision;
        } else {
          const encoded = codec.encodePair(body, json);
          json = encoded.json;
          body = encoded.html;
          revision = encoded.revision;
        }
      }
      var res = await request("PUT", dir + HTML_PATH, {
        body: body,
        headers: headers,
      });
      if (res.status === 0) return { ok: false, kind: res.kind || "network" };
      if (res.status === 412) return { ok: false, kind: "conflict" };
      if (!res.ok) return { ok: false, kind: res.kind, status: res.status };

      let nextPair;
      var jsonSaved = false;
      if (typeof payload.json === "string") {
        var jres = await request("PUT", dir + JSON_PATH, {
          body: json,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...(previousMetadata === null ? { "If-None-Match": "*" }
              : { "If-Match": previousMetadata }),
          },
        });
        jsonSaved = jres.ok;
        if (jsonSaved && res.etag) nextPair = { html: res.etag,
          ...(jres.delta && !standalone ? {delta:1} : {}),
          metadata: etagForIfMatch(jres.etag) || undefined,
          revision };
      }
      if (!jsonSaved && revision) {
        const pending = { revision, json, etag: res.etag, previousMetadata };
        const stored = await rememberPending(pending);
        return { ok: true, jsonSaved: false, etag: res.etag, pending, stored };
      }
      return { ok: true, jsonSaved: jsonSaved, etag: res.etag || null, pair: nextPair };
    }

    return {
      deleteFile: deleteFile,
      ensureDir: ensureDir,
      getFile: getFile,
      pendingWrite, retryMetadata, forgetPending,
      getBookmarks: getBookmarks,
      paths: { root: root, dir: dir, html: dir + HTML_PATH, json: dir + JSON_PATH },
      probe: probe,
      putBookmarks: putBookmarks,
      putFile: putFile,
    };
  }

  return { createDavClient: createDavClient, DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = DavflareDav;
}

if (typeof window !== "undefined") Object.assign(window, { DavflareDav });
