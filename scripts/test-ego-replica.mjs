// Standalone loopback test. Run from the repository root with npm run test:ego:bookmarks.
import { spawn, execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { extname } from "node:path";
import { randomUUID } from "node:crypto";
import Bookmarks from "../extension/bookmarks.js";

execFileSync("ego-browser", ["skill"], { stdio: "ignore" });
const space = Number(process.env.EGO_SPACE_ID || 0);
if (!Number.isSafeInteger(space) || space < 0) throw Error("Invalid EGO_SPACE_ID");
const name = "Davflare bookmarks " + randomUUID();
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const assets = new Map();
for (const dir of ["", "library/"]) {
  for (const file of readdirSync("extension/" + dir)) {
    if (types[extname(file)]) assets.set("/" + dir + file, readFileSync("extension/" + dir + file, "utf8"));
  }
}
assets.set("/credentials.js", 'const DavflareCredentials = { read: async () => JSON.parse(sessionStorage.getItem("qa-config")) };');
assets.set("/fixture.js", `sessionStorage.setItem("qa-config", JSON.stringify({replica:true,davUsername:"${name}",davPassword:"qa"}));\n` +
  readFileSync("scripts/ego-chrome-fixture.js", "utf8"));
for (const path of ["/bookmarks.html", "/popup.html"]) {
  assets.set(path, assets.get(path).replace("<head>", '<head><script src="fixture.js"></script>'));
}

// A versioned two-file WebDAV fixture. A stale writer must actually get a 412.
const seed = Bookmarks.normalizeModel({ bookmarks: Array.from({length: 1030}, (_, i) => ({
  id: "seed-" + i, title: "Sample " + i, url: "https://example.org/sample/" + i,
  added: 1700000000123, folder: "Demo/" + i % 20, tags: ["qa", "测试"],
})) });
const files = Bookmarks.encodePair(Bookmarks.serializeHtml(seed), Bookmarks.modelToJsonText(seed));
const tags = { html: '"initial-html"', json: '"initial-json"' };
const requests = [];
let fault = "";
const server = createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  res.setHeader("Cache-Control", "no-store");
  const send = (status, body = "", type = "text/plain") =>
    res.writeHead(status, { "Content-Type": type + "; charset=utf-8" }).end(body);
  if (req.headers.host !== server.address().address + ":" + server.address().port) return send(403);
  if (req.method === "GET" && assets.has(path)) return send(200, assets.get(path), types[extname(path)]);
  if (path === "/stats") return send(200, JSON.stringify(requests), "application/json");
  if (path === "/fault" && req.method === "POST" && ["metadata", "offline", "online", "race"].includes(req.headers["x-qa"])) {
    fault = req.headers["x-qa"];
    return send(204);
  }
  const key = /^\/webdav\/bookmarks\/bookmarks\.(html|json)$/.exec(path)?.[1];
  if (!key) return send(404);
  requests.push({ method: req.method, key, at: Date.now() });
  if (fault === "offline") return req.socket.destroy();
  if (req.method === "GET") {
    res.setHeader("ETag", tags[key]);
    if (req.headers["if-none-match"] === tags[key]) return send(304);
    if (req.headers.range === "bytes=0-") {
      const n = Buffer.byteLength(files[key]);
      res.setHeader("Content-Range", "bytes 0-" + (n - 1) + "/" + n);
      return send(206, files[key]);
    }
    return send(200, files[key]);
  }
  if (req.method !== "PUT") return send(405);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (key === "html" && fault === "race") {
    // A different device commits between GET and PUT.
    fault = "";
    const next = Bookmarks.modelFromJson(files.json).model;
    next.bookmarks.find(b => b.id === "seed-1").note = "concurrent server edit";
    Object.assign(files, Bookmarks.encodePair(Bookmarks.serializeHtml(next), Bookmarks.modelToJsonText(next)));
    for (const file of ["html", "json"]) tags[file] = '"' + randomUUID() + '"';
  }
  if (req.headers["if-match"] !== tags[key]) return send(412);
  if (key === "json" && fault === "metadata") {
    fault = "";
    return send(503);
  }
  files[key] = Buffer.concat(chunks).toString();
  tags[key] = '"' + randomUUID() + '"';
  res.setHeader("ETag", tags[key]);
  return send(204);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const moduleUrl = new URL("./ego-replica.mjs", import.meta.url).href.replaceAll("'", "%27");
const round = async code => {
  const proc = spawn("ego-browser", ["nodejs", "-e", code], { stdio: "inherit" });
  const [exit] = await once(proc, "exit");
  if (exit !== 0) throw Error("ego-browser round failed");
};
try {
  await round(`const mod=await import('${moduleUrl}');await mod.run('${base}',${space},'${name}')`);
  if (!space) await round(`const task=await useTaskSpace('${name}');await task.finish({keep:[]})`);
} finally {
  server.close();
  server.closeAllConnections();
}
