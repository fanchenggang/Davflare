// Real Worker handlers and isolated in-memory R2. Serve only the preview output.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { readFileSync, readdirSync, statSync, writeFileSync, unlinkSync } from "node:fs";
import { join, extname, resolve } from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
const directory = "redesign-artifacts/i18n";
const release = process.argv.includes("--release");
const seven = release || process.argv.includes("--seven");
const root = release ? "build" : join(directory, seven ? "seven" : "preview");
const types = {".html":"text/html", ".js":"application/javascript", ".css":"text/css", ".json":"application/json",
  ".svg":"image/svg+xml", ".png":"image/png", ".wasm":"application/wasm", ".webmanifest":"application/manifest+json"};
const assets = new Map();
function addAssets(dir, prefix) {
  for (const name of readdirSync(dir, {recursive:true})) {
    const file = join(dir,name);
    if (statSync(file).isFile()) assets.set(prefix + name.replaceAll("\\","/"),file);
  }
}
addAssets(root, "/");
if (seven) {
  const website = process.env.DAVFLARE_WEBSITE || "../Davflare-Website";
  addAssets(join(website, release ? "dist-site" : join(directory, "site")), "/website/");
  addAssets(release ? "../Davflare-Sponsor/dist-preview" : "../Davflare-Sponsor/test-results/seven", "/sponsor/");
}
const test = process.argv.includes("--test");
// Pause each small file PUT in the disposable test Worker until the UI has switched
// languages. Keep the real request, authentication, storage and response intact.
const entry = seven && test ? {stdin:{resolveDir:process.cwd(), contents:`
  import worker from "./worker/index.ts";
  export default { async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/__test/upload") {
      return env.GATE.fetch(request);
    }
    if (request.method === "PUT" && url.pathname.startsWith("/webdav/")) {
      await env.GATE.fetch(request.url);
    }
    return worker.fetch(request, env);
  }};
`}} : {entryPoints:["worker/index.ts"]};
const script = await build({...entry, bundle:true, write:false, format:"esm", target:"es2022", platform:"browser"});
const username = "pilot", password = randomBytes(18).toString("hex");
const uploads = new Map();
async function uploadGate(request) {
  const url = new URL(request.url);
  if (url.pathname === "/__test/upload") {
    const state = uploads.get(url.searchParams.get("name"));
    if (request.method === "POST") state?.release();
    return Response.json(state?.count ?? 0);
  }
  const name = decodeURIComponent(url.pathname.slice("/webdav/".length));
  const existing = uploads.get(name);
  if (existing) existing.count++;
  else await new Promise(resolve => {
    const timer = setTimeout(resolve, 30000);
    uploads.set(name, {count:1, release() { clearTimeout(timer); resolve(); }});
  });
  return new Response(null, {status:204});
}
const mf = new Miniflare(convertV4MiniflareOptions({
  host:"127.0.0.1", port:0,
  outboundService: () => new Response("Offline", { status: 503 }),
  modules:true, script:script.outputFiles[0].text, compatibilityDate:"2024-06-20",
  r2Buckets:["BUCKET"],
  bindings:{WEBDAV_USERNAME:username,WEBDAV_PASSWORD:password,WEBDAV_PUBLIC_READ:"0"},
  serviceBindings:{ ...(seven && test ? { GATE:uploadGate } : {}), ASSETS: async request=>{
    const path = new URL(request.url).pathname;
    if (seven && path === "/sponsor/api/public") return Response.json({
      local: true, contact: "test@example.invalid", wall: [],
      config: { CNY: [1000,3000], USD: [500,1000], channels: ["wechat","alipay","bank"] },
    });
    if (seven && path.startsWith("/sponsor/api/")) return Response.json({}, {status:401});
    const file = assets.get(path.endsWith("/") ? path + "index.html" : path);
    if (!file) return new Response("Not found",{status:404});
    return new Response(readFileSync(file), {headers:{"Content-Type":types[extname(file)] || "application/octet-stream",
      "Cache-Control":"no-store","X-Robots-Tag":"noindex"}});
  }}
}));
const origin = (await mf.ready).origin;
const config = test ? "qa-" + process.pid + ".json" : "qa-local.json";
const file = join(directory, config);
writeFileSync(file, JSON.stringify({origin,username,password}),{mode:0o600});
console.log(origin + (seven ? "/website/" : "/repo/en/"), "PID",process.pid);
async function dispose() {
  await mf.dispose();
  if (JSON.parse(readFileSync(file, "utf8")).origin === origin) unlinkSync(file);
}
if (!test) {
  console.log("Temporary sign-in details:", file);
  process.on("SIGINT", async () => { await dispose(); process.exit(); });
} else {
  const round = async code => {
    const browser = spawn("ego-browser", ["nodejs", "-e", code], {stdio:"inherit"});
    const [exit] = await once(browser, "exit");
    if (exit !== 0) throw Error("Browser verification failed");
  };
  try {
    execFileSync("ego-browser", ["skill"], {stdio:"ignore"});
    const existing = process.env.EGO_TASK_NAME;
    const task = JSON.stringify(existing || "Davflare i18n " + process.pid);
    // A new tab can be an extension-owned page. Leave that page alone.
    const page = existing && process.env.EGO_PAGE
      ? "task.page(" + JSON.stringify(process.env.EGO_PAGE) + ")" : "await task.newPage()";
    const moduleUrl = new URL(seven ? "./ego-seven.mjs" : "./ego-core.mjs", import.meta.url).href;
    await round(`const task=await ${existing ? "useTaskSpace" : "createTaskSpace"}(${task});
      const mod=await import(${JSON.stringify(moduleUrl)});
      await mod.run(${page},${JSON.stringify(resolve(directory))},undefined,${JSON.stringify(config)});`);
    if (!existing) await round(`const task=await useTaskSpace(${task});await task.finish({keep:[]})`);
  } finally {
    await dispose();
  }
}
