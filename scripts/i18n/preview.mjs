// Assemble only the pilot route. Never write to the publishing directories.
import { readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "vite";
import MarkdownIt from "markdown-it";
import { ids, locales, sitePath } from "../../shared/i18n/resolve.mjs";
import { pathToFileURL } from "node:url";
import { readDomain } from "./catalog.mjs";

const siteRoot = resolve(process.env.DAVFLARE_WEBSITE || "../Davflare-Website", "website");
const { parseGuide } = await import(pathToFileURL(join(siteRoot, "guides.mjs")));
const sponsorRoot = process.argv[2] || "../Davflare-Sponsor";
const sponsorBuild = join(sponsorRoot, "test-results/i18n");
if (!existsSync(join(sponsorBuild, "index.html")))
  throw Error("Run npm run build:i18n in the Sponsor checkout first.");
const target = "redesign-artifacts/i18n/preview";
const drive = "redesign-artifacts/i18n/drive";
const read = path => readFileSync(path, "utf8");
const write = (path, text) => {
  const file = join(target, path);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text);
};
const md = new MarkdownIt();
const labels = readDomain("drive");
const slug = "guides/deploy-cloudflare-workers/";
cpSync(drive, target, { recursive: true });
cpSync(sponsorBuild, join(target, "sponsor"), { recursive: true });
cpSync(join(siteRoot, "style.css"), join(target, "guide.css"));
cpSync("docs/screenshots/drive-home.png", join(target, "drive-home.png"));

function page(id, heading, body, link, next, label) {
  return `<!doctype html><html lang="${locales[id].tag}"><head>
<meta charset="utf-8"><meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${md.utils.escapeHtml(heading)} · Davflare</title><link rel="stylesheet" href="/guide.css">
<style>body{padding:clamp(16px,4vw,54px)}.pilot{max-width:800px;margin:auto;overflow-wrap:anywhere}
.pilot nav{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:36px;font-size:14px}
.pilot [aria-current]{font-weight:700;color:var(--orange,#ab4414)}
.pilot h1{font-size:clamp(30px,5vw,52px);line-height:1.1;margin-bottom:24px}
.pilot article{max-width:none}.pilot img{max-width:100%}.pilot ol{padding-left:24px}
.pilot .next{display:inline-block;background:#a43e10;color:white;padding:12px 18px;border-radius:10px;margin:24px 0}
</style></head><body><main class="pilot">
<nav>${ids.map(key=>`<a hreflang="${locales[key].tag}" href="${link(key)}" ${key===id?'aria-current="page"':''}>${locales[key].name}</a>`).join("")}</nav>
<h1>${md.utils.escapeHtml(heading)}</h1><article class="prose">${body}</article>
<a class="next" href="${next}">${label} →</a></main></body></html>`;
}
const repo = id => "/repo/" + id + "/";
const guide = id => sitePath(id, slug);
for (const id of ids) {
  const filename = id === "en" ? "README.md" : "README." + locales[id].tag + ".md";
  const markdown = read(filename).replaceAll("\r\n", "\n");
  const introduction = markdown.split("\n\n").find(p => p.startsWith("**") && !p.includes("README."));
  const file = join(siteRoot, "guides", id, "deploy-cloudflare-workers.md");
  // Remap the public guide destination to the local preview.
  const tokens = md.parse(markdown, {}).flatMap(token => token.children ?? []);
  const link = tokens.findIndex(token => token.type === "link_open" && token.attrGet("href") === "https://davflare.com" + guide(id));
  if (link < 0 || !tokens[link + 1].content || !introduction) throw Error(filename + " missing guide or introduction");
  const paragraphs = markdown.split("\n\n");
  const desc = id === "zh" || id === "en" ? introduction :
    introduction + "\n\n" + paragraphs[paragraphs.indexOf(introduction) + 1];
  write(repo(id) + "index.html", page(id, "Davflare", md.render(desc), repo, guide(id),
    md.utils.escapeHtml(tokens[link + 1].content)));
  const content = parseGuide(read(file), file);
  write(guide(id) + "index.html", page(id, content.title, md.render(content.intro) + content.html,
    guide, "/?lang=" + id + "#/", labels[id].loginTitle));
}

// Bundle a real unpacked extension, then add the local browser fixture to a separate copy.
const unpacked = "redesign-artifacts/i18n/unpacked";
mkdirSync(unpacked, {recursive:true});
for (const name of readdirSync("extension")) {
  if (/\.(css|js|html|json)$/.test(name) || ["library", "icons", "_locales"].includes(name))
    cpSync("extension/" + name, join(unpacked, name), {recursive:true});
}
await build({configFile:false, publicDir:false, logLevel:"error", build:{
  outDir: unpacked, emptyOutDir:false, target:"es2021", minify:false,
  lib:{entry:"scripts/i18n/preview-extension.mjs", name:"DavflarePreview", formats:["iife"], fileName:()=>"preview.js"}
}});
cpSync("scripts/i18n/preview-extension.css", join(unpacked,"preview.css"));
for (const name of ["popup.html", "finder.html"]) {
  const path = join(unpacked, name);
  writeFileSync(path, read(path).replace('<script type="module" src="sponsorUi.js"></script>', '')
    .replace("</head>", '<link rel="stylesheet" href="preview.css"></head>')
    .replace('<script src="credentials.js">','<script src="preview.js"></script><script src="credentials.js">'));
}
cpSync(unpacked, join(target,"qa"), {recursive:true, filter: path => path !== join(unpacked, "sponsor")});
cpSync(sponsorBuild, join(unpacked, "sponsor"), {recursive:true});
for (const name of ["popup.html", "finder.html"]) {
  const path = "qa/" + name;
  write(path, read(join(target,path)).replace("<head>", '<head><script src="fixture.js"></script>'));
}
write("qa/fixture.js", `
sessionStorage.setItem("qa-config", JSON.stringify({localTrial:true}));
` + read("scripts/ego-chrome-fixture.js") + `
const lang = new URLSearchParams(location.search).get("lang") || "en";
chrome.tabs.query = async () => [{id:1,title:"Davflare " + lang,url:"https://example.org/locales/" + lang}];
chrome.tabs.create = async ({url}) => { location.href = url; };
`);
console.log("Seven routes assembled in", target, "with local extension and sponsor preview");
