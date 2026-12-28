// Loaded by ego-browser nodejs. The driver operates only its own loopback tabs.
import assert from "node:assert/strict";

export async function run(base, space, name) {
  assert.equal(new URL(base).hostname, "127.0.0.1");
  const task = space ? await useTaskSpace((await listTaskSpaces()).find(s => s.id === space).name)
    : await createTaskSpace(name);
  console.log("Ego Lite task", task.spaceId, base);
  const stats = async () => (await fetch(base + "/stats")).json();
  const puts = async () => (await stats()).filter(r => r.method === "PUT");
  const fault = async kind => {
    const response = await fetch(base + "/fault", { method: "POST", headers: { "X-QA": kind } });
    assert.equal(response.status, 204);
  };
  const remote = async () => {
    const get = key => fetch(base + "/webdav/bookmarks/bookmarks." + key).then(r => r.text());
    const meta = JSON.parse(await get("json"));
    assert((await get("html")).includes("Davflare revision " + meta.davflareRevision + " paired"));
    return meta.bookmarks;
  };
  // Opening a protected extension new tab can prevent navigation on p1.
  const library = await task.newPage();
  let popup = await task.newPage();
  const wait = (fn, arg, timeout = 12000) => library.waitForFunction(fn, arg, { timeout });
  const ready = () => wait(() => !!window.state?.replica && !window.inflightSync && !state.unavailable);
  const reload = async () => { await library.reload(); await ready(); };
  const sync = async () => {
    await library.click("#libRefresh");
    await ready();
  };
  // A second client writes directly to the test server, never to IndexedDB.
  const peerEdit = async (id, note) => {
    const ok = await library.evaluate(async ({ id, note }) => {
      const dav = DavflareDav.createDavClient(await readLibraryConfig());
      const current = await dav.getBookmarks();
      const model = Bookmarks.parseRemoteLibrary(current);
      model.bookmarks.find(b => b.id === id).note = note;
      const result = await dav.putBookmarks({
        html: Bookmarks.serializeHtml(model), json: Bookmarks.modelToJsonText(model),
        etag: current.etag, pair: current.pair,
      });
      return result.ok && result.jsonSaved;
    }, {id, note});
    assert(ok);
  };
  try {
    await library.goto(base + "/bookmarks.html?view=bookmarks");
    await ready();
    assert.equal(await library.evaluate(() => state.model.bookmarks.length), 1030);
    const save = async (item, note) => {
      await popup.goto(base + "/popup.html?item=" + item);
      await popup.waitForSelector("#saveBtn:enabled");
      if (!await popup.evaluate(() => document.querySelector("#annotations").open)) await popup.click("#annotationsLabel");
      await popup.fill("#saveNote", note);
      await popup.evaluate(() => {
        document.querySelector("#saveBtn").addEventListener("click", () => {
          const start = performance.now();
          const el = document.querySelector("#saveStatus");
          const observer = new MutationObserver(() => {
            if (!el.classList.contains("ok")) return;
            window.qaElapsed = Math.round(performance.now() - start);
            observer.disconnect();
          });
          observer.observe(el, {attributes:true, childList:true});
        }, {once:true});
      });
      await popup.click("#saveBtn");
      await popup.waitForFunction(() => Number.isFinite(window.qaElapsed) && !document.querySelector("#undoSave").hidden);
      await wait(note => state.replica.dirty && !inflightSync && state.model.bookmarks.some(b => b.note === note), note);
      return popup.evaluate(() => window.qaElapsed);
    };
    const before = (await stats()).length;
    const times = [];
    for (let i = 0; i < 3; i++) times.push(await save(i, "local " + i));
    assert.equal((await stats()).length, before, "the save path must not contact WebDAV");
    const due = await library.evaluate(async () => (await DavflareReplica.read(state.scope)).due);
    await popup.close();
    popup = null;
    await peerEdit("seed-0", "remote change");
    assert.equal((await puts()).length, 2);
    console.log("PASS popup, local ack ms", times, "zero bookmark requests, live library");
    await wait(() => !state.replica.dirty && !state.replica.error && !inflightSync, undefined, 50000);
    const uploaded = await puts();
    assert.deepEqual(uploaded.map(r => r.key), ["html", "json", "html", "json"]);
    assert(uploaded[2].at >= due, "upload started before the last save's debounce expired");
    const rows = await remote();
    assert.equal(rows.length, 1033);
    assert.equal(rows.find(b => b.id === "seed-0").note, "remote change");
    for (let i = 0; i < 3; i++) assert.equal(rows.find(b => b.url.endsWith("/qa/" + i)).note, "local " + i);
    console.log("PASS one conditional pair after leaving popup, delay ms", uploaded[2].at - due + 30000);
    popup = await task.newPage();
    const id = rows.find(b => b.url.endsWith("/qa/0")).id;
    await save(0, "our conflicting edit");
    await peerEdit(id, "their conflicting edit");
    const checkpoint = (await puts()).length;
    await sync();
    await library.waitForSelector("#replicaStatus button");
    await library.click("#replicaStatus button");
    await library.waitForSelector("dialog.importReview[open]");
    const review = await library.evaluate(() => document.querySelector("dialog.importReview").innerText);
    assert(review.includes("our conflicting edit") && review.includes("their conflicting edit"));
    await library.click("dialog.importReview .ghost");
    await reload();
    assert.equal((await puts()).length, checkpoint);
    assert.equal(await library.evaluate(() => state.replica.conflicts), 1);
    await library.click("#replicaStatus button");
    await library.click("dialog.importReview label:first-child input");
    await library.click("dialog.importReview .primary");
    await wait(() => !state.replica.conflicts && state.replica.dirty && !inflightSync);
    await sync();
    await wait(() => !state.replica.dirty);
    assert.equal((await remote()).find(b => b.id === id).note, "our conflicting edit");
    console.log("PASS conflict, cancel, reload, explicit local choice and server readback");
    await save(1, "retry metadata only");
    await fault("metadata");
    const prior = (await puts()).length;
    await sync();
    await wait(() => state.replica.error === "partial" && state.replica.dirty);
    await reload();
    await library.click("#replicaStatus button");
    await wait(() => !state.replica.error && !state.replica.dirty && !inflightSync);
    assert.deepEqual((await puts()).slice(prior).map(r => r.key), ["html", "json", "json"]);
    assert.equal((await remote()).find(b => b.url.endsWith("/qa/1")).note, "retry metadata only");
    console.log("PASS metadata 503, reload and JSON-only retry");
    await fault("offline");
    await save(2, "offline edit");
    await sync();
    await wait(() => state.replica.error === "network" && state.replica.dirty);
    await reload();
    assert(await library.evaluate(() => state.model.bookmarks.some(b => b.note === "offline edit")));
    await fault("online");
    assert.equal((await remote()).find(b => b.url.endsWith("/qa/2")).note, "local 2");
    const priorRace = (await puts()).length;
    await fault("race");
    await sync();
    await wait(() => state.replica.error === "conflict" && state.replica.dirty);
    assert.deepEqual((await puts()).slice(priorRace).map(r => r.key), ["html"]);
    const serverBeforeRetry = await remote();
    assert.equal(serverBeforeRetry.find(b => b.id === "seed-1").note, "concurrent server edit");
    assert.equal(serverBeforeRetry.find(b => b.url.endsWith("/qa/2")).note, "local 2");
    await library.click("#replicaStatus button");
    await wait(() => !state.replica.error && !state.replica.dirty && !inflightSync);
    const final = await remote();
    assert.equal(final.length, 1033);
    assert.equal(final.find(b => b.id === "seed-1").note, "concurrent server edit");
    assert.equal(final.find(b => b.url.endsWith("/qa/2")).note, "offline edit");
    assert.deepEqual((await puts()).slice(priorRace).map(r => r.key), ["html", "html", "json"]);
    console.log("PASS offline reload, 412 before metadata PUT, merge and retry without duplicates");
  } catch (error) {
    for (const page of [library, popup].filter(Boolean)) {
      console.log(page.label, (await page.snapshot().catch(() => "")).slice(0, 500));
    }
    throw error;
  } finally {
    await popup?.close();
    await library.evaluate(async expected => {
      if (location.origin !== expected || !window.DavflareReplica) return;
      const scope = LibraryTools.scope(await readLibraryConfig());
      // Only remove this run's randomly scoped test library.
      await new Promise((resolve, reject) => {
        const open = indexedDB.open("davflare-bookmarks", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("libraries", "readwrite");
          tx.objectStore("libraries").delete(scope);
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          db.close();
        };
      });
      for (const key of ["qa-revision", "qa-alarm"]) localStorage.removeItem(key);
    }, base);
    await library.close();
  }
}
