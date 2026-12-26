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
      try {
        chrome.tabs.onUpdated.removeListener(listener);
      } catch (err) {
        /* listener already gone */
      }
    }
    chrome.tabs.onUpdated.addListener(listener);
    setTimeout(function () {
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

async function loadSnapshots() {
  var made = await makeClient();
  if (!made.cfg.instanceUrl) {
    appState.snapshots = Snapshots.normalize(null);
    appState.snapshotsEtag = null;
    return;
  }
  var res = await made.client.getFile(SNAP_FILE);
  // First-time libraries have no snapshots.json yet (GET 404). Treat as an
  // empty index so capture can create the file; do not surface as a hard error.
  if (!res.ok) {
    var softEmpty =
      res.missing ||
      res.status === 404 ||
      res.kind === "http404" ||
      res.kind === "disabled";
    if (softEmpty) {
      appState.snapshots = Snapshots.normalize(null);
      appState.snapshotsEtag = null;
    }
    // Transient network/auth errors: keep any prior in-memory index.
    return;
  }
  if (res.missing) {
    appState.snapshots = Snapshots.normalize(null);
    appState.snapshotsEtag = null;
    return;
  }
  appState.snapshotsEtag = res.etag;
  var parsed = null;
  if (res.text) {
    try {
      parsed = JSON.parse(res.text);
    } catch (err) {
      parsed = null;
    }
  }
  appState.snapshots = Snapshots.normalize(parsed);
}

async function persistSnapshots() {
  var made = await makeClient();
  if (!made.cfg.instanceUrl) return false;

  async function writeOnce(etag) {
    return made.client.putFile(
      SNAP_FILE,
      JSON.stringify(appState.snapshots, null, 2),
      "application/json; charset=utf-8",
      etag
    );
  }

  /** 201 Created often omits ETag; re-GET so the next replace can If-Match. */
  async function rememberEtag(put) {
    if (put && put.etag) {
      appState.snapshotsEtag = put.etag;
      return;
    }
    var tip = await made.client.getFile(SNAP_FILE);
    if (tip.ok && !tip.missing && tip.etag) {
      appState.snapshotsEtag = tip.etag;
    }
  }

  var put = await writeOnce(appState.snapshotsEtag);
  // #112: first-time create can 412 when a stale/wrong If-Match was sent
  // (or tip etag never learned after a prior 201). Keep in-memory upserts —
  // do NOT loadSnapshots() here (that wiped the new entry on GET 404).
  if (!put.ok && put.kind === "conflict") {
    var pending = appState.snapshots;
    var remote = await made.client.getFile(SNAP_FILE);
    if (!remote.ok) {
      setSnapStatus(t.snapConflict);
      return false;
    }
    if (remote.missing) {
      appState.snapshotsEtag = null;
      appState.snapshots = pending;
      put = await writeOnce(null);
    } else {
      appState.snapshotsEtag = remote.etag || null;
      appState.snapshots = pending;
      put = await writeOnce(appState.snapshotsEtag);
    }
  }

  if (put.ok) {
    await rememberEtag(put);
    return true;
  }
  if (put.kind === "conflict") {
    setSnapStatus(t.snapConflict);
  }
  return false;
}

function renderSnapSection() {
  var bookmark = tagDialogBookmark;
  if (!bookmark) return;
  var entry = Snapshots.findByBookmarkId(appState.snapshots, bookmark.id);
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

  await loadSnapshots();
  var prior = Snapshots.findByBookmarkId(appState.snapshots, bookmark.id);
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

  var made = await makeClient();
  var previous = Snapshots.findByBookmarkId(appState.snapshots, bookmark.id);
  var id = Snapshots.makeId();
  var put = await made.client.putFile(Snapshots.fileName(id), html, "text/html; charset=utf-8");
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
  if (previous && previous.id && previous.id !== id) {
    await made.client.deleteFile(Snapshots.fileName(previous.id));
  }
  appState.snapshots = Snapshots.upsert(appState.snapshots, {
    id: id,
    bookmarkId: bookmark.id,
    url: bookmark.url,
    title: bookmark.title,
    capturedAt: Date.now(),
    size: html.length,
  });
  var ok = await persistSnapshots();
  setSnapStatus(ok ? t.snapSaved : t.snapConflict);
  renderSnapSection();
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
  var made = await makeClient();
  var del = await made.client.deleteFile(Snapshots.fileName(entry.id));
  if (!del.ok) {
    setSnapStatus(errorText(del.kind));
    return;
  }
  appState.snapshots = Snapshots.remove(appState.snapshots, entry.id);
  var ok = await persistSnapshots();
  if (ok) setSnapStatus(t.snapDeleted);
  renderSnapSection();
  if (ok) renderItems();
}
