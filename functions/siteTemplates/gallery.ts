import { pageLang } from "./base";
import { NAV_MAX_LINKS, ALBUM_MAX_IMAGES, PageLang, NavGroup, AlbumImage, pageLabel, escapeHtml, safeJson, isSafeNavHref, countNavLinks, docShell, ALBUM_MANIFEST_NAME } from "./base";

export function renderNavPage(options: {
  layout?: "tiles" | "compact";
  lang: PageLang;
  title: string;
  groups: NavGroup[];
}): string {
  const count = countNavLinks(options.groups);
  if (count > NAV_MAX_LINKS) {
    throw new Error(`bookmark limit exceeded: ${count} > ${NAV_MAX_LINKS}`);
  }
  const lang = pageLang(options.lang);
  const sections = options.groups
    .filter((group) => group.links.length > 0)
    .map((group) => {
      const items = group.links
        .map((link) => {
          const title = escapeHtml(link.title || link.href);
          if (!isSafeNavHref(link.href)) {
            return `<li><span class="dead">${title}</span></li>`;
          }
          const href = escapeHtml(link.href.trim());
          const icon = options.layout === "tiles" ? `<span class="initial" aria-hidden="true">${escapeHtml(Array.from(link.title || link.href)[0] || "•")}</span>` : "";
          return `<li><a href="${href}" target="_blank" rel="noopener noreferrer">${icon}${title}</a></li>`;
        })
        .join("");
      return `<section class="group"><h2>${escapeHtml(group.name)}</h2><ul class="links">${items}</ul></section>`;
    })
    .join("");
  const layout = options.layout === "tiles" ? " nav-tiles" : options.layout === "compact" ? " nav-compact" : "";
  const body = `<section class="card${layout}">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(pageLabel(lang, "siteNavCount", { count }))}</p>
  ${sections || `<p class="empty">${escapeHtml(pageLabel(lang, "siteNavEmpty"))}</p>`}
</section>`;
  return docShell(lang, options.title, body);
}

export function renderAlbumPage(options: {
  lang: PageLang;
  title: string;
  images: AlbumImage[];
}): string {
  if (options.images.length > ALBUM_MAX_IMAGES) {
    throw new Error(
      `album image limit exceeded: ${options.images.length} > ${ALBUM_MAX_IMAGES}`
    );
  }
  const lang = pageLang(options.lang);
  const images = options.images.filter(
    (image) => image.name && image.name !== ALBUM_MANIFEST_NAME && image.src
  );
  const tiles = images
    .map((image, index) => {
      const src = escapeHtml(image.src);
      const name = escapeHtml(image.name);
      return `<li><button type="button" class="tile" data-i="${index}"><img src="${src}" alt="${name}" loading="${index<3?"eager":"lazy"}" decoding="async"><span>${name}</span></button></li>`;
    })
    .join("");
  const payload = safeJson(
    images.map((image) => ({ src: image.src, name: image.name }))
  );
  const body = `<section class="card">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(pageLabel(lang, "siteAlbumCount", { count: images.length }))}</p>
  ${
    tiles
      ? `<ul class="grid">${tiles}</ul>`
      : `<p class="empty">${escapeHtml(pageLabel(lang, "siteAlbumEmpty"))}</p>`
  }
</section>
<div id="lightbox" class="lightbox" hidden>
  <img id="lb-img" alt="">
  <p id="lb-cap" class="lb-cap"></p>
  <div class="lb-bar">
    <button type="button" id="lb-prev">${escapeHtml(pageLabel(lang, "siteAlbumPrev"))}</button>
    <button type="button" id="lb-next">${escapeHtml(pageLabel(lang, "siteAlbumNext"))}</button>
    <button type="button" id="lb-close">${escapeHtml(pageLabel(lang, "siteAlbumClose"))}</button>
  </div>
</div>`;
  const script = `<script type="application/json" id="album-data">${payload}</script>
<script>
(function () {
  var dataNode = document.getElementById("album-data");
  var items = [];
  try { items = JSON.parse(dataNode ? dataNode.textContent || "[]" : "[]"); } catch (e) { items = []; }
  var box = document.getElementById("lightbox");
  var img = document.getElementById("lb-img");
  var cap = document.getElementById("lb-cap");
  var i = 0;
  function show(n) {
    if (!items.length || !box || !img) return;
    i = (n + items.length) % items.length;
    img.src = items[i].src;
    img.alt = items[i].name;
    if (cap) cap.textContent = items[i].name + "  " + (i + 1) + " / " + items.length;
    box.hidden = false;
  }
  function hide() {
    if (!box || !img) return;
    box.hidden = true;
    img.removeAttribute("src");
  }
  var tiles = document.querySelectorAll(".tile");
  for (var t = 0; t < tiles.length; t++) {
    tiles[t].addEventListener("click", function (event) {
      var btn = event.currentTarget;
      var idx = Number(btn.getAttribute("data-i") || "0");
      show(idx);
    });
  }
  var prev = document.getElementById("lb-prev");
  var next = document.getElementById("lb-next");
  var closeBtn = document.getElementById("lb-close");
  if (prev) prev.addEventListener("click", function () { show(i - 1); });
  if (next) next.addEventListener("click", function () { show(i + 1); });
  if (closeBtn) closeBtn.addEventListener("click", hide);
  document.addEventListener("keydown", function (event) {
    if (!box || box.hidden) return;
    if (event.key === "ArrowLeft") show(i - 1);
    else if (event.key === "ArrowRight") show(i + 1);
    else if (event.key === "Escape") hide();
  });
})();
</script>`;
  return docShell(lang, options.title, body, script);
}
