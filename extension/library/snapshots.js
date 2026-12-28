"use strict";

/* ---------- snapshots ---------- */

var SNAP_FILE = "snapshots.json";
var SNAPSHOT_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Runs inside the captured page (MAIN world): best-effort inlines CORS-readable
 * images as data URLs, strips scripts/iframes, returns the serialized HTML.
 * Must stay fully self-contained — it is serialized, not closure-called.
 */
var PAGE_CAPTURE_FUNC = function () {
  return (async function () {
    var imgs = Array.prototype.slice.call(document.images || []).slice(0, 50);
    await Promise.all(
      imgs.map(function (img) {
        if (!img || !img.src || img.src.indexOf("data:") === 0) return Promise.resolve();
        return fetch(img.src, { mode: "cors", credentials: "omit" })
          .then(function (res) {
            return res.ok ? res.blob() : null;
          })
          .then(function (blob) {
            if (!blob || blob.size > 2 * 1024 * 1024) return;
            return new Promise(function (resolve) {
              var reader = new FileReader();
              reader.onload = function () {
                img.src = String(reader.result);
                resolve();
              };
              reader.onerror = function () {
                resolve();
              };
              reader.readAsDataURL(blob);
            });
          })
          .catch(function () {});
      })
    );
    var root = document.documentElement ? document.documentElement.cloneNode(true) : null;
    if (!root) return "";
    var junk = root.querySelectorAll("script, iframe, noscript");
    for (var i = 0; i < junk.length; i++) {
      if (junk[i].parentNode) junk[i].parentNode.removeChild(junk[i]);
    }
    return "<!DOCTYPE html>" + root.outerHTML;
  })();
};

function waitForTabComplete(tabId, timeoutMs) {
  return new Promise(function (resolve, reject) {
    var settled = false;
    var listener = function (id, info) {
      if (id === tabId && info && info.status === "complete") {
        cleanup();
        resolve();
      }
    };
    function cleanup() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        chrome.tabs.onUpdated.removeListener(listener);
      } catch (err) {
        /* listener already gone */
      }
    }
    chrome.tabs.onUpdated.addListener(listener);
    var timer = setTimeout(function () {
      cleanup();
      reject(new Error("snapshot tab timeout"));
    }, timeoutMs);
    chrome.tabs
      .get(tabId)
      .then(function (tab) {
        if (tab && tab.status === "complete") {
          cleanup();
          resolve();
        }
      })
      .catch(function () {});
  });
}

function setSnapStatus(message) {
  $("snapInfo").textContent = message || "";
}

async function loadSnapshots(made) {
  made = made || await makeClient();
  if (!made.cfg.instanceUrl) {
    appState.snapshots = Snapshots.normalize(null);
    appState.snapshotsEtag = null;
    return false;
  }
  const res = await made.client.getFile(SNAP_FILE, {optional: true});
  if (res.missing || res.status === 404 || res.kind === "http404") {
    appState.snapshots = Snapshots.normalize(null);
    appState.snapshotsEtag = null;
    return true;
  }
  // Don't replace a valid local index on a transport or parsing failure.
  if (!res.ok || !res.etag || res.etag === "*" || /^W\//i.test(res.etag)) return false;
  let parsed;
  try { parsed = JSON.parse(res.text); } catch { return false; }
  if (!Array.isArray(parsed?.snapshots)) return false;
  appState.snapshots = Snapshots.normalize(parsed);
  appState.snapshotsEtag = res.etag;
  return true;
}

async function persistSnapshots(client, next, etag) {
  const body = JSON.stringify(next, null, 2);
  const write = (version) => client.putFile(
    SNAP_FILE, body, "application/json; charset=utf-8", version, { createOnly: !version }
  );
  let result = await write(etag);
  if (etag && result.kind === "conflict") {
    const tip = await client.getFile(SNAP_FILE);
    // Only retry a missing index, still guarded against a concurrent create.
    if (tip.ok && tip.missing) result = await write(null);
  }
  if (!result.ok) return false;
  appState.snapshots = next;
  appState.snapshotsEtag = result.etag || null;
  if (!result.etag) {
    const tip = await client.getFile(SNAP_FILE);
    if (tip.ok && tip.text === body && appState.snapshots === next)
      appState.snapshotsEtag = tip.etag;
  }
  return true;
}

function renderSnapSection() {
  var bookmark = tagDialogBookmark;
  if (!bookmark) return;
  var entry = Snapshots.findByBookmarkId(appState.snapshots, bookmark.id);
  if (globalThis.driveLibrary) $("snapSection").hidden = !entry;
  $("snapCapture").textContent = entry ? t.snapUpdate : t.snapCapture;
  $("snapView").disabled = !entry;
  $("snapDownload").disabled = !entry;
  $("snapDelete").disabled = !entry;
  if (entry) {
    setSnapStatus(
      BookmarksView.formatRelative(entry.capturedAt, Date.now(), lang) +
        " · " +
        BookmarksView.formatBytes(entry.size)
    );
  } else {
    setSnapStatus(t.snapNone);
  }
}

/** True for http(s) pages that scripting may inject into once host perm is granted. */
function isCapturableUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    var u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch (err) {
    return false;
  }
}

/**
 * Request optional_host_permissions for the page origin so executeScript can run.
 * Must be invoked without a prior await in the click stack — permissions.request
 * needs the user-gesture token. Already-granted origins resolve immediately.
 */
async function ensureCaptureHostPermission(pageUrl) {
  if (!chrome.permissions || typeof chrome.permissions.request !== "function") {
    return { granted: false, reason: "unavailable" };
  }
  var originPattern;
  try {
    originPattern = new URL(pageUrl).origin + "/*";
  } catch (err) {
    return { granted: false, reason: "restricted" };
  }
  try {
    var granted = await chrome.permissions.request({ origins: [originPattern] });
    return { granted: Boolean(granted), reason: granted ? "ok" : "denied" };
  } catch (err) {
    return { granted: false, reason: "denied" };
  }
}

function classifyCaptureError(err) {
  var msg = err && err.message ? String(err.message) : String(err || "");
  if (/snapshot tab timeout/i.test(msg) || /timeout/i.test(msg)) return "load";
  if (/Cannot access contents|Missing host permission|Cannot access a chrome|The extensions gallery|frame with URL/i.test(msg)) {
    return "inject";
  }
  if (/permission|host permission|Cannot create item/i.test(msg)) return "inject";
  return "generic";
}

async function captureSnapshotFor(bookmark) {
  if (!bookmark || !chrome.scripting) {
    setSnapStatus(t.snapCaptureFail);
    return;
  }
  if (!isCapturableUrl(bookmark.url)) {
    setSnapStatus(t.snapRestricted);
    return;
  }
  // Host permission FIRST — preserve click user-gesture (no prior await).
  var host = await ensureCaptureHostPermission(bookmark.url);
  if (!host.granted) {
    setSnapStatus(host.reason === "restricted" ? t.snapRestricted : t.snapHostDenied);
    return;
  }

  const made = await makeClient();
  if (!await loadSnapshots(made)) return setSnapStatus(t.snapLoadFail);
  const base = appState.snapshots;
  const etag = appState.snapshotsEtag;
  var prior = Snapshots.findByBookmarkId(base, bookmark.id);
  if (prior) {
    var okReplace = await new Promise(function (resolve) {
      confirmThen(
        t.snapReplaceConfirm,
        function () {
          resolve(true);
        },
        function () {
          resolve(false);
        }
      );
    });
    if (!okReplace) return;
  }
  setSnapStatus(t.snapCapturing);

  var tab = null;
  var html = "";
  try {
    try {
      tab = await chrome.tabs.create({ url: bookmark.url, active: false });
    } catch (createErr) {
      setSnapStatus(t.snapLoadFail);
      return;
    }
    if (!tab || tab.id == null) {
      setSnapStatus(t.snapLoadFail);
      return;
    }
    try {
      await waitForTabComplete(tab.id, 25000);
    } catch (timeoutErr) {
      setSnapStatus(t.snapLoadFail);
      return;
    }
    // Reject chrome-error / blocked interstitial pages.
    try {
      var loaded = await chrome.tabs.get(tab.id);
      var loadedUrl = loaded && loaded.url ? String(loaded.url) : "";
      if (
        !loadedUrl ||
        /^chrome(?:-error|-extension)?:/i.test(loadedUrl) ||
        /^about:(?!blank)/i.test(loadedUrl)
      ) {
        setSnapStatus(t.snapLoadFail);
        return;
      }
    } catch (getErr) {
      setSnapStatus(t.snapLoadFail);
      return;
    }
    var results;
    try {
      results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: PAGE_CAPTURE_FUNC,
      });
    } catch (injectErr) {
      var kind = classifyCaptureError(injectErr);
      setSnapStatus(
        kind === "inject" ? t.snapInjectFail : kind === "load" ? t.snapLoadFail : t.snapCaptureFail
      );
      return;
    }
    html =
      results && results[0] && typeof results[0].result === "string"
        ? results[0].result
        : "";
  } finally {
    if (tab && tab.id != null) {
      try {
        chrome.tabs.remove(tab.id);
      } catch (removeErr) {
        /* tab may already be gone */
      }
    }
  }
  if (!html) {
    setSnapStatus(t.snapCaptureFail);
    return;
  }
  if (html.length > SNAPSHOT_MAX_BYTES) {
    setSnapStatus(t.snapTooLarge);
    return;
  }

  var id = Snapshots.makeId();
  var put = await made.client.putFile(Snapshots.fileName(id), html, "text/html; charset=utf-8", null, { createOnly: true });
  if (!put.ok) {
    var writeMsg = t.snapWriteFail;
    if (put.kind === "disabled" || put.kind === "http404" || put.status === 404) {
      writeMsg = t.snapWriteFailPath;
    } else if (put.kind) {
      writeMsg = errorText(put.kind) || t.snapWriteFail;
    }
    setSnapStatus(writeMsg);
    return;
  }
  const next = Snapshots.upsert(base, {
    id: id,
    bookmarkId: bookmark.id,
    url: bookmark.url,
    title: bookmark.title,
    capturedAt: Date.now(),
    size: html.length,
  });
  const ok = await persistSnapshots(made.client, next, etag);
  // Never remove the previous file until its replacement is committed.
  if (ok && prior) await made.client.deleteFile(Snapshots.fileName(prior.id));
  if (!ok) await loadSnapshots(made);
  renderSnapSection();
  setSnapStatus(ok ? t.snapSaved : t.snapConflict);
  if (ok) renderItems();
}

async function fetchSnapshotHtml(entry) {
  var made = await makeClient();
  var file = await made.client.getFile(Snapshots.fileName(entry.id));
  if (!file.ok) {
    setSnapStatus(errorText(file.kind));
    return null;
  }
  if (file.missing) {
    setSnapStatus(t.snapMissing);
    return null;
  }
  return String(file.text || "");
}

async function viewSnapshot(entry) {
  var html = await fetchSnapshotHtml(entry);
  if (html === null) return;
  if (globalThis.driveLibrary) return previewDriveSnapshot(html, entry.title);
  var blob = new Blob([html], { type: "text/html" });
  var url = URL.createObjectURL(blob);
  chrome.tabs.create({ url: url });
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 5 * 60 * 1000);
}

async function downloadSnapshot(entry) {
  var html = await fetchSnapshotHtml(entry);
  if (html === null) return;
  var blob = new Blob([html], { type: "text/html" });
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url;
  a.download = entry.id + ".html";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 5000);
}

async function deleteSnapshot(entry) {
  const made = await makeClient();
  const next = Snapshots.remove(appState.snapshots, entry.id);
  if (!appState.snapshotsEtag || !await persistSnapshots(made.client, next, appState.snapshotsEtag)) {
    await loadSnapshots(made);
    renderSnapSection();
    setSnapStatus(t.snapConflict);
    return;
  }
  const del = await made.client.deleteFile(Snapshots.fileName(entry.id));
  renderSnapSection();
  renderItems();
  setSnapStatus(del.ok ? t.snapDeleted : errorText(del.kind));
}
