import { sunset } from "../../shared/collectionArt.mjs";
import type { Handler, Env } from "../../worker/http";
import { contentDisposition } from "../api/_disposition";
import { copyKey, load, root, validId } from "./store";
import { lineage, resolveMembers, safeUrl } from "./sources";
import type { Member, Publication } from "../../shared/collections";

const policy = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};
const missing = () => new Response(null, { status: 404, headers: policy });
const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

// The viewer reads only the already-rendered selection. No user text enters the script.
const viewer = `
 const box=document.querySelector("dialog"), photos=Array.from(document.querySelectorAll("main a.photo"));
 const img=box.querySelector("img"), caption=box.querySelector("output"), original=box.querySelector("a");
 let index=0,start=0;
 function show(i){
   index=(i+photos.length)%photos.length;
   const link=photos[index];
   img.src=original.href=link.href;
   img.alt=link.querySelector("b").textContent;
   caption.textContent=(index+1)+" / "+photos.length+" · "+img.alt;
 }
 if(box.showModal){
   photos.forEach((link,i)=>link.addEventListener("click",event=>{
     if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
     event.preventDefault();show(i);box.showModal();
   }));
   box.querySelector("#prev").onclick=()=>show(index-1);
   box.querySelector("#next").onclick=()=>show(index+1);
   box.querySelector("#close").onclick=()=>box.close();
   box.onclose=()=>img.removeAttribute("src");
   box.onkeydown=e=>{if(e.key==="ArrowRight")show(index+1);if(e.key==="ArrowLeft")show(index-1)};
   img.ontouchstart=e=>{start=e.touches[0].clientX};
   img.ontouchend=e=>{const d=start-e.changedTouches[0].clientX;if(Math.abs(d)>50)show(index+Math.sign(d))};
 }`;

function page(
  pub: Publication,
  rows: Member[],
  base: string,
  zh: boolean,
  nonce: string,
) {
  const title = esc(pub.title);
  const tile = (m: Member) => {
    const label = esc(m.title);
    if (m.kind === "bookmark" && m.url && safeUrl(m.url)) {
      return `<a href="${esc(m.url)}" rel="noopener noreferrer" target="_blank"><span class="link">↗</span><b>${label}</b><small>${esc(new URL(m.url).hostname)}</small></a>`;
    }
    const href = base + "/" + m.id;
    const icon = m.image
      ? '<img loading="lazy" src="' + href + '" alt="">'
      : "<span>↓</span>";
    return `<a ${m.image ? 'class="photo" ' : ""}href="${href}">${icon}<b>${label}</b>${m.image ? "" : zh ? "<small>下载文件</small>" : "<small>Download file</small>"}</a>`;
  };
  const images = rows.filter((x) => x.image).length;
  return `<!doctype html><html lang="${zh ? "zh-CN" : "en"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
 <style>
 :root{color-scheme:light dark;--muted:light-dark(#675e57,#c9beb8);--line:light-dark(#e8e4de,#383b41)}
 body{font:16px/1.55 system-ui,sans-serif;margin:auto;max-width:1120px;padding:clamp(16px,4vw,54px);background:light-dark(#faf9f6,#141619);color:light-dark(#252321,#f3f0ec);overflow-wrap:anywhere}
 header{isolation:isolate;position:relative;overflow:hidden;border-radius:20px;margin-bottom:28px;padding:clamp(22px,5vw,64px);background:#412824;color:white}
 header svg,header:after{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
 header:after{content:"";background:linear-gradient(90deg,#1e1025ed,#2a13286b 59%,#26132412)}
 header small{color:#fff3e5;letter-spacing:.1em}h1{margin:8px 0 0;font:700 clamp(29px,4vw,50px)/1.25 "Songti SC",Georgia,serif;letter-spacing:.045em;text-shadow:0 1px 5px #26182790}
 main{display:grid;gap:clamp(12px,2vw,24px);grid-template-columns:repeat(3,minmax(0,1fr))}
 @media(max-width:720px){main{grid-template-columns:repeat(2,minmax(0,1fr))}header{padding-block:42px}main b{font-size:14px}}
 a{color:inherit;text-decoration:none}main a{min-width:0}a:is(:hover,:focus-visible),button:focus-visible{outline:2px solid #e87a32;outline-offset:3px;border-radius:14px}
 main img,main span{display:grid;place-items:center;width:100%;aspect-ratio:1.8;object-fit:cover;border-radius:13px;background:#ef9d3533;color:#cd7b21;font-size:42px}
 main .link{background:#9274d329;color:light-dark(#6042a2,#bea8ff)}
 b{display:block;padding-top:10px}small,footer{color:var(--muted)}footer{margin-top:42px;border-top:1px solid var(--line);padding:20px 0;font-size:14px}
 dialog{width:min(94vw,1100px);max-width:96vw;max-height:96dvh;background:#191719;color:white;padding:0;border:none;border-radius:14px}
 dialog::backdrop{background:#0a090cdd}dialog img{width:100%;height:70dvh;object-fit:contain;touch-action:pan-y pinch-zoom}
 nav{display:flex;align-items:center;gap:5px;padding:9px}output{margin-right:auto;font-size:14px}
 nav button,nav a{background:transparent;color:white;border:0;display:grid;place-items:center;min-width:42px;height:44px;font-size:24px;cursor:pointer}
 nav button[hidden]{display:none}
 .files{display:block}.files a{display:grid;grid-template-columns:46px 1fr;column-gap:14px;align-items:center;padding:14px 0;border-bottom:1px solid var(--line)}
 .files span{grid-row:1/3;border-radius:12px;aspect-ratio:1;font-size:22px}.files b{padding:0}
 header.compact{padding:0 0 16px;color:inherit;background:none;border-radius:0;border-bottom:1px solid var(--line);margin-bottom:10px}
 header.compact:after{display:none}header.compact small{color:var(--muted)}header.compact h1{font:700 clamp(24px,4vw,36px)/1.25 system-ui;text-shadow:none}
 </style><header class="${images ? "scenic" : "compact"}">${images ? sunset : ""}<small>${zh ? "精选资料" : "COLLECTION"} · ${rows.length}</small><h1>${title}</h1></header>
 <main class="${images ? "gallery" : "files"}">${rows.map(tile).join("") || (zh ? "暂无可用内容" : "No items available")}</main>
 ${images ? `<dialog aria-label="${zh ? "浏览图片" : "Photo viewer"}"><img alt=""><nav><output aria-live="polite"></output><button id="prev" ${images < 2 ? "hidden" : ""} aria-label="${zh ? "上一张" : "Previous image"}">‹</button><button id="next" ${images < 2 ? "hidden" : ""} aria-label="${zh ? "下一张" : "Next image"}">›</button><a download aria-label="${zh ? "下载原图" : "Download original"}">↓</a><button id="close" aria-label="${zh ? "关闭" : "Close"}">×</button></nav></dialog><script nonce="${nonce}">${viewer}</script>` : ""}
 ${pub.attribution ? '<footer><a href="https://davflare.com/' + (zh ? "zh/" : "") + 'demo/?view=collection" rel="noreferrer">' + (zh ? "由 Davflare 构建" : "Made with Davflare") + " ↗</a></footer>" : ""}</html>`;
}
export const showcase: Handler<Env> = async ({ request, env }) => {
  if (!["GET", "HEAD"].includes(request.method)) return missing();
  const path = new URL(request.url).pathname.replace(/\/$/, "");
  const [, , id, token, item, ...rest] = path.split("/");
  if (
    !validId(id) ||
    !validId(token) ||
    rest.length ||
    (item !== undefined && !validId(item))
  )
    return missing();
  const prefix = await root(env);
  const record = await load(env.BUCKET, prefix, id);
  const pub = record?.doc.publication;
  if (!pub || record.doc.deleted || pub.token !== token) return missing();
  const head = request.method === "HEAD";
  if (!item) {
    const nonce = crypto.randomUUID().replaceAll("-", "");
    const rows =
      pub.mode === "live"
        ? await resolveMembers(env.BUCKET, pub.items)
        : pub.items;
    return new Response(
      head
        ? null
        : page(
            pub,
            rows,
            path,
            /^zh/i.test(request.headers.get("Accept-Language") || ""),
            nonce,
          ),
      {
        headers: {
          ...policy,
          "Content-Security-Policy":
            policy["Content-Security-Policy"] +
            "; script-src 'nonce-" +
            nonce +
            "'",
          "Content-Type": "text/html; charset=utf-8",
        },
      },
    );
  }
  const m = pub.items.find((row) => row.id === item);
  if (!m || m.kind !== "file") return missing();
  const key = pub.mode === "snapshot" ? copyKey(prefix, pub, m.id) : m.key;
  const range = request.headers.get("Range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    return new Response(null, { status: 416, headers: policy });
  // Check the actual returned object, not a HEAD from before the read.
  const obj = await env.BUCKET.get(
    key,
    range ? { range: new Headers({ range }) } : {},
  );
  if (!obj || !obj.body) return missing();
  if (pub.mode === "live" && lineage(obj) !== m.identity) {
    await obj.body.cancel?.().catch(() => {});
    return missing();
  }
  if (head) await obj.body.cancel?.().catch(() => {});
  const headers = new Headers({
    ...policy,
    "Content-Type": m.image || "application/octet-stream",
    "Content-Disposition": contentDisposition(
      m.title,
      m.image ? "inline" : "attachment",
    ),
    "Accept-Ranges": "bytes",
  });
  let status = 200;
  if (range && obj.range) {
    const start =
      "suffix" in obj.range
        ? Math.max(0, obj.size - obj.range.suffix)
        : obj.range.offset || 0;
    const length =
      "length" in obj.range && obj.range.length !== undefined
        ? Math.min(obj.size - start, obj.range.length)
        : obj.size - start;
    headers.set(
      "Content-Range",
      `bytes ${start}-${start + length - 1}/${obj.size}`,
    );
    headers.set("Content-Length", String(length));
    status = 206;
  } else headers.set("Content-Length", String(obj.size));
  return new Response(head ? null : obj.body, { status, headers });
};
