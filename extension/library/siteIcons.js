"use strict";

// A disposable, independent WebDAV index. Neither client contacts bookmark
// destinations. Only Chrome's local favicon service supplies image bytes.
const SiteIcons = (() => {
  const file = "davflare-favicons.json";
  const maxBytes = 2 * 1024 * 1024;
  const maxSites = 2048;
  const prefix = "data:image/png;base64,";
  let icons = globalThis.driveLibrary?.icons.read()?.icons || new Map();
  let running, queued;
  function origin(url) {
    try {
      const u = new URL(url);
      if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
    } catch {}
    return "";
  }
  function localUrl(url) {
    return (
      chrome.runtime.getURL("_favicon/?pageUrl=") +
      encodeURIComponent(url) +
      "&size=64"
    );
  }
  // Never put a URL, SVG or arbitrary data URI from the server in an img.
  function valid(data) {
    if (
      typeof data !== "string" ||
      data.length > 32768 ||
      !/^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(data)
    )
      return false;
    const header = atob(data.slice(0, 32));
    return (
      header.length === 24 &&
      header.slice(12, 16) === "IHDR" &&
      [16, 20].every(
        (i) =>
          header.slice(i, i + 3) === "\0\0\0" &&
          header.charCodeAt(i + 3) <= 128 &&
          header.charCodeAt(i + 3) > 0,
      )
    );
  }
  function decode(text) {
    if (!text || text.length > maxBytes) throw Error("Invalid icon index");
    const data = JSON.parse(text);
    if (
      data.version !== 1 ||
      !Array.isArray(data.images) ||
      !Array.isArray(data.sites) ||
      data.sites.length > maxSites ||
      data.images.length > maxSites ||
      !data.images.every(valid)
    )
      throw Error("Invalid icon data");
    const result = new Map();
    for (const [site, i] of data.sites) {
      if (
        !site ||
        origin(site) !== site ||
        !Number.isInteger(i) ||
        !data.images[i]
      )
        throw Error("Invalid site");
      result.set(site, data.images[i]);
    }
    return result;
  }
  function encode(entries) {
    const images = [],
      sites = [],
      ids = new Map();
    let bytes = 64;
    for (const [site, png] of entries) {
      if (!png || sites.length >= maxSites) continue;
      const size = site.length + 24 + (ids.has(png) ? 0 : png.length + 4);
      if (bytes + size > maxBytes) continue;
      bytes += size;
      if (!ids.has(png)) ids.set(png, images.push(png) - 1);
      sites.push([site, ids.get(png)]);
    }
    return JSON.stringify({ version: 1, images, sites });
  }
  function display(wrap, src) {
    const img = document.createElement("img");
    img.alt = "";
    img.width = img.height = 20;
    img.loading = "lazy";
    img.decoding = "async";
    img.onload = () => wrap.classList.add("hasIcon");
    img.onerror = () => {
      wrap.classList.remove("hasIcon");
      img.remove();
    };
    img.src = src;
    wrap.appendChild(img);
  }
  function attach(wrap, item) {
    if (!globalThis.driveLibrary) return display(wrap, localUrl(item.url));
    const site = origin(item.url);
    if (!site) return;
    wrap.dataset.site = site;
    if (icons.has(site)) display(wrap, prefix + icons.get(site));
  }
  function paint(next) {
    icons = next;
    for (const el of document.querySelectorAll(".favicon[data-site]")) {
      const png = icons.get(el.dataset.site);
      const img = el.querySelector("img");
      if (img && img.src === prefix + png) continue;
      img?.remove();
      el.classList.remove("hasIcon");
      if (png) display(el, prefix + png);
    }
  }
  async function localPng(url) {
    try {
      const response = await fetch(localUrl(url));
      if (!response.ok) return;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length > 24576) return;
      const png = btoa(String.fromCharCode(...bytes));
      if (valid(png)) return png;
    } catch {}
  }
  async function update(made, force) {
    const { cfg, client } = made;
    const key = LibraryTools.scope(cfg);
    if (key !== state.scope || storageMode(cfg.instanceUrl) !== "davflare")
      return;
    const drive = globalThis.driveLibrary;
    const stamp = "davflare.iconSync." + key;
    const tag = state.etag;
    const sites = new Map();
    let recent = false;
    if (!drive) {
      if (!cfg.username || !cfg.password || !tag) return;
      const last = JSON.parse(localStorage.getItem(stamp) || "null");
      recent = !force && last && Date.now() - last.time < 6 * 3600000;
      if (recent && last.etag === tag) return;
      // Capture the verified model before awaiting I/O. A later edit may fail.
      for (const item of state.model.bookmarks) {
        if (item.deleted) continue;
        const site = origin(item.url);
        if (site && !sites.has(site)) sites.set(site, item.url);
        if (sites.size >= maxSites) break;
      }
    }
    const previous = drive?.icons.read();
    const remote = await client.getFile(file, {
      optional: true,
      headers: previous?.etag ? { "If-None-Match": previous.etag } : {},
    });
    if (!remote.ok || remote.notModified || key !== state.scope) return;
    const old = remote.missing ? new Map() : decode(remote.text);
    if (drive) {
      drive.icons.write({ icons: old, etag: remote.etag });
      paint(old);
      return;
    }
    if (
      !remote.missing &&
      (!remote.etag ||
        /^(W\/|\*|""$|null$|undefined$)/i.test(remote.etag.trim()))
    )
      return;
    // Deduplicate locally, including the shared Chromium placeholder. Do not
    // replace a real icon from another browser with the generic globe.
    const fallback =
      sites.size && (await localPng("https://davflare.invalid/"));
    const next = new Map(old);
    const queue = sites.entries();
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (const [site, url] of queue) {
          if (key !== state.scope || tag !== state.etag) return;
          if (recent && old.has(site)) continue;
          const png = await localPng(url);
          if (png && (png !== fallback || !old.has(site))) next.set(site, png);
        }
      }),
    );
    if (
      key !== state.scope ||
      tag !== state.etag ||
      key !== LibraryTools.scope(await loadConfig())
    )
      return;
    const body = encode(
      Array.from(sites.keys())
        .sort()
        .map((site) => [site, next.get(site)]),
    );
    if (body !== remote.text && (!remote.missing || next.size)) {
      const saved = await client.putFile(
        file,
        body,
        "application/json",
        remote.etag,
        { createOnly: !!remote.missing },
      );
      if (!saved.ok) return;
    }
    localStorage.setItem(
      stamp,
      JSON.stringify({ etag: tag, time: Date.now() }),
    );
  }
  function sync(made, force = false) {
    // An icon failure, quota limit or competing tab must never fail a bookmark save.
    if (running) {
      queued = { made, force: force || queued?.force };
      return running;
    }
    running = update(made, force)
      .catch(() => {})
      .finally(() => {
        running = null;
        if (queued) {
          const next = queued;
          queued = null;
          return sync(next.made, next.force);
        }
      });
    return running;
  }
  return { attach, sync };
})();
