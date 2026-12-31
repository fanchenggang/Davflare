import { buildSync } from "esbuild";
import MarkdownIt from "markdown-it";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { locales, sitePath } from "../shared/i18n/resolve.mjs";
import { dest, languages, dictionary } from "./locale.mjs";

// Reuse the publishing renderer without loading the drive UI. Workers Builds
// installs dependencies in website/, while the renderer lives in src/app/.
const bundle = buildSync({
  stdin: {
    contents: 'export { createDocsMarkdown, parseDoc, refId, renderDocsSite } from "./src/app/docsSite"',
    resolveDir: process.cwd(),
  },
  nodePaths: [resolve("website/node_modules")],
  bundle: true, write: false, platform: "node", format: "esm",
});
const { createDocsMarkdown, parseDoc, refId, renderDocsSite } =
  await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64"));
const md = createDocsMarkdown(MarkdownIt);
const escape = md.utils.escapeHtml;

export function buildFieldNotes(lang) {
  const notes = dictionary(lang).notes;
  const prefix = sitePath(lang, "field-notes/").slice(1);
  const note = (name, text) => parseDoc(md, {
    name, key: "Public/" + name, size: Buffer.byteLength(text),
  }, text);
  const docs = [
    note("Start.md", `# ${notes.start}\n\n![${notes.alt}](cover.png)\n\n${notes.story}\n\n[[Map|${notes.map}]]`),
    note("Map.md", `# ${notes.map}\n\n${notes.route}\n\n[[Start|${notes.start}]]`),
  ];
  const site = renderDocsSite(md, {
    lang, docs, title: notes.title, pageNames: ["Start.html", "Map.html"],
    byRef: new Map([[refId("md", "Public", "cover.png"), "Public/cover.png"]]),
    imageRels: new Map([["Public/cover.png", "assets/cover.png"]]),
  });
  // Directory routes work on both Workers and static hosts under a prefix.
  for (const { name, html } of [{ name: "index.html", html: site.index }, ...site.pages]) {
    const slug = name === "index.html" ? "" : name.split(".")[0].toLowerCase() + "/";
    const up = slug ? "../" : "./";
    const root = "../".repeat((prefix + slug).split("/").length - 1);
    const links = languages.map(id =>
      `<a lang="${locales[id].tag}" href="${root}${sitePath(id, "field-notes/" + slug).slice(1)}"${id === lang ? ' aria-current="page"' : ""}>${escape(locales[id].name)}</a>`
    ).join(" ");
    const nav = `<nav class="sample-bar"><a href="${up}../guides/publish-obsidian/">← ${escape(notes.back)}</a>
      <details><summary>${escape(locales[lang].name)}</summary>${links}</details></nav>`;
    const page = html
      .replace(/href="(Start|Map|index)\.html"/g, (_, key) => `href="${up}${key === "index" ? "" : key.toLowerCase() + "/"}"`)
      .replace('src="assets/cover.png"', `src="${root}field-notes-cover.png"`)
      .replace("</head>", `<meta name="robots" content="noindex,follow">
        <style>
        .sample-bar a,.md a{color:light-dark(#93420c,#ffae63);text-underline-offset:3px}
        a:focus-visible,summary:focus-visible{outline:2px solid currentColor;outline-offset:3px}
        .sample-bar{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 20px}.sample-bar summary{cursor:pointer}.sample-bar a{display:inline-block;padding:5px 0}.sample-bar details a{margin-right:12px}.sample-bar [aria-current]{font-weight:bold;text-decoration:underline}</style></head>`)
      .replace('<header class="brand">Davflare</header>', nav);
    mkdirSync(dest + prefix + slug, { recursive: true });
    writeFileSync(dest + prefix + slug + "index.html", page);
  }
}
