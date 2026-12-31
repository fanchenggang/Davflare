import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import pages from "./runtime/index.js";
import { s3Bucket } from "./s3.mjs";

const {
  WEBDAV_USERNAME,
  WEBDAV_PASSWORD,
  SITES_HOST,
  BOOKMARK_CHECK_HOSTS,
  ACTION_WEBHOOK_URL,
  MOUNTS_KEY,
  S3_BUCKET,
  PORT = "8080",
  PUBLIC_ORIGIN,
} = process.env;
if (!WEBDAV_USERNAME || !WEBDAV_PASSWORD) throw Error("Set WEBDAV_USERNAME and WEBDAV_PASSWORD");
if (!S3_BUCKET?.trim()) throw Error("Set S3_BUCKET to a dedicated S3 bucket");
const origin = new URL(PUBLIC_ORIGIN || "http://localhost:" + PORT);
if (origin.hostname === SITES_HOST) throw Error("SITES_HOST must be separate from the private drive");
if (origin.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(origin.hostname))
  throw Error("Use HTTPS for non-local PUBLIC_ORIGIN");
const build = resolve("build");
const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".png": "image/png",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
};
const ASSETS = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const file = resolve(build, "." + (pathname === "/" ? "/index.html" : pathname));
    const type = types[extname(file)];
    if (!file.startsWith(build + sep) || !type || !["GET", "HEAD"].includes(request.method))
      return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(file), {
        headers: {
          "Content-Type": type,
          "X-Frame-Options": "DENY",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  },
};
const env = {
  BUCKET: s3Bucket(process.env),
  WEBDAV_USERNAME,
  WEBDAV_PASSWORD,
  ASSETS,
  SITES_HOST,
  BOOKMARK_CHECK_HOSTS,
  ACTION_WEBHOOK_URL,
  MOUNTS_KEY,
  WEBDAV_PUBLIC_READ: "0",
};
const server = createServer(async (req, res) => {
  try {
    const host = req.headers.host;
    if ((host !== origin.host && (!SITES_HOST || host !== SITES_HOST)) || !req.url.startsWith("/")) {
      res.writeHead(400).end();
      return;
    }
    const init = { method: req.method, headers: req.headers };
    if (!["GET", "HEAD"].includes(req.method))
      Object.assign(init, { body: Readable.toWeb(req), duplex: "half" });
    const address = origin.protocol + "//" + host + req.url;
    const result = await pages.fetch(new Request(address, init), env, {
      waitUntil: (p) => p.catch(() => console.warn("Background task failed")),
      passThroughOnException() {},
    });
    const headers = Object.fromEntries(result.headers);
    if (result.headers.getSetCookie?.().length) headers["set-cookie"] = result.headers.getSetCookie();
    res.writeHead(result.status, headers);
    if (result.body && req.method !== "HEAD") await pipeline(Readable.fromWeb(result.body), res);
    else res.end();
  } catch (e) {
    if (!res.headersSent) res.writeHead(500);
    res.end();
    console.error("Request failed", e.name, e.code || "");
  }
});
server.listen(+PORT, process.env.HOST || "127.0.0.1", () =>
  console.log("Davflare", origin.origin, "S3"),
);
for (const sig of ["SIGTERM", "SIGINT"]) process.once(sig, () => server.close(() => process.exit(0)));
