// Run via npm run test:ego. The launcher provides qa and the Ego Lite runtime.
const task = qa.space ? await useTaskSpace((await listTaskSpaces()).find(s=>s.id===qa.space).name)
  : await createTaskSpace("Davflare regression " + new URL(qa.base).port);
// The profile's initial page may be an extension new tab with protected CDP access.
const previous = (await task.tabs()).find(t => t.label && t.openedBy !== "unknown" && t.url.startsWith("http://127.0.0.1:"));
const page = previous ? task.page(previous.label) : await task.newPage();
const fs = await import("node:fs/promises");
const { default: assert } = await import("node:assert/strict");
await fs.writeFile(qa.directory + "/space", String(task.spaceId));
console.log("Ego Lite task", task.spaceId);
const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 8000 });
const visible = selector => wait(s => document.querySelector(s)?.getClientRects().length > 0, selector);
const gone = selector => wait(s => !document.querySelector(s)?.getClientRects().length, selector);
const button = name => page.click('role:button[name="' + name + '"]');
const openFileMenu = async name => {
  await gone('[role="menu"]');
  await page.click('[aria-label="qa.txt actions"]');
  await wait(() => {
    const menu = document.querySelector('[role="menu"]');
    return menu && menu.parentElement.getAnimations().every(a => a.playState !== "running");
  });
  await page.click('role:menuitem[name="' + name + '"]');
};

await page.goto(qa.base);
await visible('form input[type="password"]');
await page.evaluate(config => {
  sessionStorage.setItem("qa-config", JSON.stringify(config));
  localStorage.setItem("flaredrive.lang", "en");
}, { davUsername: qa.username, davPassword: qa.password });
await page.fill('form input[type="text"]', qa.username);
await page.fill('form input[type="password"]', qa.password);
await page.click('form button[type="submit"]');
await gone('form input[type="password"]');
console.log("PASS temporary login");

await page.goto(qa.base + "/qa/bookmarks.html?view=bookmarks");
await visible("#createBtn");
await wait(() => document.querySelector("#libRefresh") && !window.inflightSync);
await page.click("#createBtn");
await page.fill("#addUrl","https://example.org/qa#one");
await page.fill("#addTitleInput","Ego library");
await page.evaluate(() => {
  const send = window.fetch.bind(window);
  window.fetch = (url, opts) => {
    if (opts?.method === "PUT" && String(url).endsWith("bookmarks.html")) {
      window.fetch = send;
      return Promise.resolve(new Response("offline", { status: 503 }));
    }
    return send(url, opts);
  };
});
await page.click("#addSave");
await wait(() => document.querySelector("#addError").textContent.includes("503"));
assert.equal(await page.evaluate(() => document.querySelector("#addTitleInput").value), "Ego library");
// Fail only the metadata PUT on retry. The third write must not replay the HTML.
await page.evaluate(() => {
  const send = window.fetch.bind(window);
  window.qaWrites = [];
  window.fetch = (url, opts) => {
    if (opts?.method === "PUT") {
      window.qaWrites.push(new URL(url).pathname.split("/").pop());
      if (window.qaWrites.length === 2 && String(url).endsWith("bookmarks.json")) {
        return Promise.resolve(new Response("unavailable", { status: 503 }));
      }
    }
    return send(url, opts);
  };
});
await page.click("#addSave");
await gone("#addDialog[open]");
await visible("#banner button");
await page.click("#banner button");
await wait(() => !window.inflightSync && window.qaWrites.length === 3);
assert.deepEqual(await page.evaluate(() => window.qaWrites), ["bookmarks.html", "bookmarks.json", "bookmarks.json"]);
console.log("PASS partial write retries JSON only");
await visible('input.pick[aria-label="Ego library"]');
await page.click("#createBtn");
await page.fill("#addUrl", "https://example.org/qa?utm_source=repeat#one");
await page.click("#addSave");
await wait(() => document.querySelector("#addError").textContent.length > 0);
await page.click("#addCancel");
assert.equal(await page.evaluate(() => document.querySelectorAll("input.pick").length), 1);
await page.fill("#search", "no-such-entry");
await gone("input.pick");
await page.fill("#search", "Ego");
await visible("input.pick");
await page.click("input.pick");
await page.click("#batchMove");
await page.fill("#batchMoveInput", "Inbox");
await page.click("#batchMoveSave");
await visible("#undoBtn");
await page.click("#undoBtn");
await wait(() => !window.inflightSync && !document.querySelector("#undoBtn").offsetWidth);
console.log("PASS extension library 503, draft, retry, search, batch move and undo");

// Exercise the production virtualizer without uploading a synthetic collection.
await page.click("#viewList");
const perf = await page.evaluate(() => {
  const items = Array.from({ length: 10000 }, (_, i) => ({
    ...state.model.bookmarks[0], id: String(i), title: "Row " + i,
  }));
  const start = performance.now();
  VirtualRows.render(items);
  const rows = document.getElementById("rows");
  const mounted = rows.children.length;
  VirtualRows.move(rows.firstElementChild, 1, false, true);
  return { mounted, height: innerHeight, last: document.activeElement.closest(".row")?.dataset.idx,
    elapsedMs: Math.round(performance.now() - start) };
});
assert(perf.mounted > 0 && perf.mounted <= Math.ceil(perf.height / 62) + 32);
assert.equal(perf.last, "9999");
console.log("PASS 10,000-row DOM budget and End navigation", perf);
// Measure from the production input listener through the DOM update, including debounce.
const search = await page.evaluate(async () => {
  state.model = { ...state.model, bookmarks: Array.from({length:10000}, (_,i) => ({
    ...state.model.bookmarks[0], id:String(i), title:"Sample "+i, url:"https://example.org/"+i,
  })) };
  const input = document.getElementById("search"), rows = document.getElementById("rows");
  const times = [];
  for (let i = 0; i < 20; i++) {
    const query = "Sample " + (8000+i);
    const rendered = new Promise((resolve, reject) => {
      const observer = new MutationObserver(() => {
        if (!rows.textContent.includes(query)) return;
        observer.disconnect();
        clearTimeout(timer);
        resolve();
      });
      const timer = setTimeout(() => { observer.disconnect(); reject(Error("Missing " + query)); }, 3000);
      observer.observe(rows, { childList:true });
    });
    const start = performance.now();
    input.value = query;
    input.dispatchEvent(new Event("input", {bubbles:true}));
    await rendered;
    times.push(performance.now()-start);
  }
  times.sort((a,b) => a-b);
  return {p95Ms:Math.round(times[18]), maximumMs:Math.round(times[19])};
});
console.log("PASS 10,000-bookmark input-to-DOM search", search);
await page.fill("#search", "Sample");
await page.press("#search", "ArrowUp");
await wait(() => document.activeElement.closest(".row")?.dataset.idx === "9999");
await page.press("#search", "ArrowDown");
await wait(() => document.activeElement.closest(".row")?.dataset.idx === "0");
console.log("PASS search reaches both ends of 10,000 virtual rows");
// Verify that an old layout selection is ignored and two cold tabs share a single read.
const peer = await task.newPage();
await peer.goto(qa.base);
await peer.evaluate(config => sessionStorage.setItem("qa-config", JSON.stringify(config)),
  { davUsername: qa.username, davPassword: qa.password });
await page.evaluate(() => {
  localStorage.setItem("davflare.newTabLayout", "light");
  const cache = JSON.parse(localStorage.getItem("qa-library-cache"));
  cache.syncedAt = Date.now() - 61000;
  localStorage.setItem("qa-library-cache", JSON.stringify(cache));
});
const libraryURL = qa.base + "/qa/bookmarks.html";
const reads = await Promise.all([page, peer].map(async tab => {
  await tab.goto(libraryURL);
  await tab.waitForFunction(() => !window.inflightSync && document.querySelector('input.pick[aria-label="Ego library"]'));
  return tab.evaluate(() => performance.getEntriesByType("resource").filter(r => r.name.endsWith("/webdav/bookmarks/bookmarks.html")).length);
}));
assert.equal(reads[0] + reads[1], 1);
await peer.close();
assert(await page.evaluate(() => !window.DavflareDrive && !document.querySelector("#startMode") &&
  !performance.getEntriesByType("resource").some(r => r.name.endsWith("/drive/drive.js"))));
await page.fill("#search", "Ego library");
await page.press("#search", "ArrowDown");
await wait(() => document.activeElement.href === "https://example.org/qa#one");
await page.evaluate(() => {
  document.addEventListener("click", e => {
    const link = e.target.closest("a[href]");
    if (link) { e.preventDefault(); window.qaOpened = link.href; }
  }, { once: true, capture: true });
  document.querySelector("#search").focus();
});
await page.press("#search", "Enter");
assert.equal(await page.evaluate(() => window.qaOpened), "https://example.org/qa#one");
await page.click("#libRefresh");
await wait(n => !window.inflightSync && performance.getEntriesByType("resource")
  .filter(r => r.name.endsWith("/webdav/bookmarks/bookmarks.html")).length > n, reads[0]);
console.log("PASS full new tab, keyboard, shared cache, forced refresh", reads);
await page.click("#switchDrive");
await visible('#driveRoot input, #driveRoot button');
await page.click("#switchBookmarks");
await page.click("#switchDrive");
await wait(() => document.querySelector("#driveRoot button"));
assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
  .filter(r => r.name.endsWith("/drive/drive.js")).length), 1);
console.log("PASS drive loaded only on demand, once");
const embeddedFile = qa.directory + "/embedded.txt";
await fs.writeFile(embeddedFile, "Davflare upload probe 12345");
const embeddedUpload = '#driveRoot button[aria-label="Upload file"]';
await visible(embeddedUpload);
const embeddedChooser = page.waitForFileChooser({ timeout: 8000 });
await page.click(embeddedUpload);
await (await embeddedChooser).setFiles(embeddedFile);
await visible('#driveRoot [aria-label="embedded.txt actions"]');
assert(await page.evaluate(() => performance.getEntriesByType("resource").some(r =>
  r.initiatorType === "xmlhttprequest" && r.name === location.origin + "/webdav/embedded.txt")));
console.log("PASS embedded drive upload");
await page.goto(qa.base + "/qa/popup.html");
await visible("#annotationsLabel");
if (!await page.evaluate(()=>document.querySelector("#annotations").open)) await page.click("#annotationsLabel");
await visible("#saveNote");
await page.fill("#saveNote", "Ego toolbar proof");
await page.click("#saveBtn");
await wait(() => !document.getElementById("undoSave").hidden);
console.log("PASS toolbar popup");

// The simulated extension runs at the loopback origin. Its embedded drive
// removes legacy copies of web credentials on startup. Sign in again if needed.
await page.goto(qa.base);
await wait(() => document.querySelector('form input[type="password"]') || document.body.innerText.includes("Open drive"));
if (await page.evaluate(() => !!document.querySelector('form input[type="password"]'))) {
  await page.fill('form input[type="text"]', qa.username);
  await page.fill('form input[type="password"]', qa.password);
  await page.click('form button[type="submit"]');
  await gone('form input[type="password"]');
}
await page.click('text="Open drive"');
await page.click('text="Bookmarks"');
const frame = 'iframe[title="Bookmarks"]';
await wait(() => document.querySelector('iframe[title="Bookmarks"]')?.contentDocument.body.innerText.includes("Ego toolbar proof"));
const editInDrive = async title => {
  await wait(title => document.querySelector("iframe[title=Bookmarks]")?.contentDocument
    .querySelector('input.pick[aria-label="' + title + '"]'), title);
  await page.evaluate(title => {
    const doc = document.querySelector("iframe[title=Bookmarks]").contentDocument;
    const edit = doc.querySelector('input.pick[aria-label="' + title + '"]').closest(".row,.card").querySelector(".edit");
    edit.focus();
    edit.click();
  }, title);
  await wait(title => document.querySelector("iframe[title=Bookmarks]").contentDocument.activeElement.value === title, title);
};
const closeDriveLibrary = async () => {
  await page.evaluate(() => document.querySelector("iframe[title=Bookmarks]").contentDocument.querySelector("#switchDrive").click());
  await gone(frame);
};
await editInDrive("Ego library");
await page.evaluate(() => {
  const doc = document.querySelector("iframe[title=Bookmarks]").contentDocument;
  doc.querySelector("#tagTitleInput").value = "Web updated";
  doc.querySelector("#tagSave").click();
});
await wait(() => !document.querySelector("iframe[title=Bookmarks]").contentDocument.querySelector("#tagDialog").open);
try {
  await page.cdp("Emulation.setDeviceMetricsOverride", { width:320, height:480, deviceScaleFactor:1, mobile:false });
  await editInDrive("Web updated");
  assert(await page.evaluate(() => {
    const doc = document.querySelector("iframe[title=Bookmarks]").contentDocument;
    const rect = doc.querySelector("#tagSave").getBoundingClientRect();
    return doc.documentElement.scrollWidth <= doc.defaultView.innerWidth && rect.top >= 0 && rect.bottom <= doc.defaultView.innerHeight;
  }));
  await page.keyboard.press("Escape");
  await wait(() => document.querySelector("iframe[title=Bookmarks]").contentDocument.activeElement.classList.contains("edit"));
} finally {
  await page.cdp("Emulation.clearDeviceMetricsOverride", {});
}
await closeDriveLibrary();
console.log("PASS Web edit, 320x480 layout and Escape focus return");

// A read-only synthetic pair exercises variable-height Web rows on the same app.
await page.evaluate(() => {
  const send = window.fetch;
  const json = JSON.stringify({version:1,bookmarks:Array.from({length:10000}, (_,i) => ({
    id:String(i), title:"Card #"+i, url:"https://example.org/"+i, tags:["demo"], note:"Sample ".repeat(i%23),
  }))});
  window.fetch = (url, init) => {
    if (/bookmarks\.(html|json)$/.test(String(url)) && init?.method === "GET")
      return Promise.resolve(new Response(String(url).endsWith(".json") ? json : "", {headers:{etag:'"demo"'}}));
    return send(url,init);
  };
  window.restoreFetch = () => { window.fetch = send; };
});
await page.click('text="Bookmarks"');
await wait(() => document.querySelector("iframe[title=Bookmarks]")?.contentDocument.querySelector("#navAllCount")?.textContent === "10000");
const webMounted = await page.evaluate(() => {
  const doc = document.querySelector("iframe[title=Bookmarks]").contentDocument;
  doc.querySelector("#viewList").click();
  doc.defaultView.scrollTo(0,doc.documentElement.scrollHeight);
  return doc.querySelectorAll("#rows .row").length;
});
assert(webMounted > 0 && webMounted < 100);
await editInDrive("Card #9999");
await page.keyboard.press("Escape");
await wait(() => document.querySelector("iframe[title=Bookmarks]").contentDocument.activeElement.classList.contains("edit"));
await closeDriveLibrary();
await page.evaluate(() => window.restoreFetch());
console.log("PASS Web virtual rows and edit focus at 10,000", webMounted);

const chooser = page.waitForFileChooser({ timeout: 8000 });
await page.click('button[aria-label="Upload file"]');
await (await chooser).setFiles(qa.directory + "/qa.txt");
await visible('[aria-label="qa.txt actions"]');
const download = page.waitForEvent("download", { timeout: 10000 });
await openFileMenu("Download");
await (await download).saveAs(qa.directory + "/download.txt");
assert.deepEqual(await fs.readFile(qa.directory + "/download.txt"), await fs.readFile(qa.directory + "/qa.txt"));
await openFileMenu("Move");
await wait(() => document.body.innerText.includes("Choose target folder") && document.querySelector('[role="dialog"] ul'));
await button("bookmarks");
await button("Move here");
await gone('[aria-label="qa.txt actions"]');
await wait(() => !document.body.innerText.includes("Choose target folder"));
await page.click('text="bookmarks"');
await visible('[aria-label="qa.txt actions"]');
await openFileMenu("Delete");
await wait(() => document.body.innerText.includes("Move to trash"));
await button("Move to trash");
await gone('[aria-label="qa.txt actions"]');
await page.click('text="Trash"');
await wait(() => document.body.innerText.includes("Original: bookmarks/qa.txt"));
await page.click('text="qa.txt"');
await page.click('text="Restore"');
await wait(() => document.body.innerText.includes("Trash is empty"));
console.log("PASS upload, download byte equality, move, delete, restore");
