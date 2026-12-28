"use strict";
// Shared by the MV3 worker and the popup. Keep private content out of URLs.
var Clips = (() => {
  const isWeb = (value) => {
    try {
      const u = new URL(value);
      return /^https?:$/.test(u.protocol) && !u.username && !u.password;
    } catch {
      return false;
    }
  };
  function draft(info, tab) {
    const image = info.menuItemId === "davflare-clip-image";
    const source = tab?.url;
    const url = image ? info.srcUrl : source;
    const text = image ? "" : info.selectionText?.trim();
    if (!isWeb(source) || !isWeb(url) || (!image && !text)) return null;
    return {
      source,
      url,
      image,
      text,
      title: tab.title || source,
      created: Date.now(),
    };
  }
  function append(note, text) {
    return note && text && !note.includes(text)
      ? note + "\n\n" + text
      : note || text;
  }
  // Only use decoded pixels already accessible to the source page. Cross-origin
  // images remain ordinary image bookmarks when the canvas is not readable.
  function thumbnail(url) {
    const image = Array.from(document.images).find(
      (i) => i.currentSrc === url && i.naturalWidth,
    );
    if (!image) return "";
    const canvas = document.createElement("canvas");
    const ratio = Math.min(
      1,
      560 / image.naturalWidth,
      340 / image.naturalHeight,
    );
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    try {
      canvas
        .getContext("2d")
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.78, 0.55, 0.35]) {
        const cover = canvas.toDataURL("image/webp", quality);
        if (cover.length < 48000) return cover;
      }
    } catch {
      /* tainted canvas */
    }
    return "";
  }
  async function open(info, tab) {
    const clip = draft(info, tab);
    if (!clip) {
      failFeedback(
        pickLang() === "zh"
          ? "仅支持网页文字和 HTTP(S) 图片。"
          : (globalThis.DavflareI18n?.text ?? String)("Select web text or an HTTP(S) image."),
      );
      return;
    }
    if (clip.image) {
      try {
        const [frame] = await chrome.scripting.executeScript({
          target: { tabId: tab.id, frameIds: [info.frameId || 0] },
          func: thumbnail,
          args: [clip.url],
        });
        clip.cover = frame?.result || "";
      } catch {
        /* restricted frame; keep the image URL */
      }
    }
    const id = crypto.randomUUID();
    const key = "clip." + id;
    await chrome.storage.session.set({ [key]: clip });
    try {
      await chrome.windows.create({
        type: "popup",
        width: 432,
        height: 740,
        url: chrome.runtime.getURL("popup.html?clip=" + id),
      });
    } catch (e) {
      await chrome.storage.session.remove(key);
      throw e;
    }
  }
  async function consume(id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) return null;
    const key = "clip." + id;
    const clip = (await chrome.storage.session.get(key))[key];
    await chrome.storage.session.remove(key);
    if (!clip || Date.now() - clip.created > 120000) return null;
    return clip;
  }
  return { draft, append, open, consume };
})();
if (typeof module !== "undefined") module.exports = Clips;
