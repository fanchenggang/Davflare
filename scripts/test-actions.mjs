// Run via test-actions.sh, using disposable loopback-only R2 buckets and credentials.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await verifyActions(process.env, fetch, true);
export async function verifyActions({ BASE, WEBDAV_USER, WEBDAV_PASS }, fetch, runCli = false) {
  assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(BASE) && WEBDAV_PASS && WEBDAV_USER);
  const admin = "Basic " + Buffer.from(WEBDAV_USER + ":" + WEBDAV_PASS).toString("base64");
  async function send(auth, path, body, status = 200, method = body ? "POST" : "GET", headers = {}) {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        Authorization: auth,
        "X-Davflare-UI": "1",
        "Content-Type": "application/json",
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    const raw = await res.text();
    assert.equal(
      res.status,
      status,
      path + " " + (body?.action || "") + " " + (res.ok ? "unexpected success" : raw.slice(0, 180)),
    );
    if (res.headers.get("Content-Type")?.includes("json") && raw) return JSON.parse(raw);
    return raw;
  }
  const rights = ["read", "modify", "upload", "delete", "share", "publish"];
  async function issue(name, directories, confirm = false, permissions = rights) {
    const policy = directories ? { directories, confirm, permissions } : undefined;
    const row = await send(admin, "/api/keys", { name, policy });
    assert.deepEqual(row.policy, policy);
    return { id: row.id, auth: "Bearer " + row.key };
  }
  const post = (auth, body, status) => send(auth, "/api/actions", body, status);
  const action = (auth, action, args = {}, status) => post(auth, { action, args }, status);
  const result = (job) => {
    assert.equal(job.state, "done");
    assert.equal(job.results[0].ok, true, job.results[0].error);
    return job.results[0].value;
  };
  const owner = (body) => post(admin, body);
  const rpc = async (auth, name, args) =>
    (
      await send(auth, "/mcp", {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      })
    ).result;
  const cli = (auth, ...args) =>
    JSON.parse(
      execFileSync(process.execPath, ["cli/dist/index.js", ...args], {
        encoding: "utf8",
        env: { ...process.env, DAVFLARE_SERVER: BASE, DAVFLARE_KEY: auth.slice(7) },
      }),
    );
  const { auth: legacy } = await issue("legacy");
  const { auth: direct } = await issue("all", "all");
  const { auth: read } = await issue("read", ["work"], false, ["read"]);
  const { auth: drop } = await issue("upload", ["work"], false, ["upload"]);
  const smartKey = await issue("smart", ["work", "Shared/nested"], true);
  const smart = smartKey.auth;
  for (const dirs of [[], [""], ["../work"], ["_$flaredrive$"], ["work//nested"]]) {
    await send(
      admin,
      "/api/keys",
      { name: "bad", policy: { directories: dirs, permissions: rights, confirm: false } },
      400,
    );
  }
  const upload = (auth, folder, content, code = 201) =>
    send(auth, "/api/upload?overwrite=1&path=" + folder, content, code, "POST", {
      "X-File-Name": "a.txt",
      "Content-Type": "text/plain",
    });
  await upload(legacy, "work", "first");
  await upload(legacy, "work2", "private");
  await upload(legacy, "Shared/nested", "other");
  assert.equal((await rpc(legacy, "list", {})).isError ?? false, false);
  assert.equal((await send(read, "/api/list")).items.length, 1);
  assert.equal((await send(smart, "/api/list?path=Shared")).items[0].name, "nested");
  assert.deepEqual((await send(smart, "/api/search?q=a.txt")).items.map((x) => x.key).sort(), [
    "Shared/nested/a.txt",
    "work/a.txt",
  ]);
  await send(read, "/api/list?path=work2", undefined, 403);
  await send(smart, "/api/download?path=work/a.txt", undefined, 403);
  await send(read, "/api/rename", { from: "work/a.txt", to: "work/b.txt" }, 403);
  const { auth: publisher } = await issue("publisher", "all", false, ["modify", "publish"]);
  const destination = "sites/demo/a.txt";
  await send(publisher, "/api/rename", { from: "work/a.txt", to: destination }, 403);
  await action(publisher, "file_move", { path: "work/a.txt", to: destination }, 403);
  assert.equal((await rpc(publisher, "move", { from: "work/a.txt", to: destination })).isError, true);
  await send(drop, "/api/list", undefined, 403);
  await upload(drop, "work", "overwrite", 409);
  await upload(drop, "work/drop", "new");
  await upload(drop, "work2", "outside", 403);
  assert.equal(await send(read, "/api/download?path=work/a.txt"), "first");
  await action(smart, "file_move", { path: "work/a.txt", to: "work2/a.txt" }, 403);
  assert((await owner({ action: "folders" })).items.includes("work"));
  assert(!JSON.stringify(await action(smart, "find")).includes("work2"));
  const paths = [];
  let cursor;
  do {
    const page = await action(smart, "find", { source: "files", limit: 1, cursor });
    paths.push(...page.files.map((x) => x.path));
    cursor = page.cursor;
  } while (cursor);
  assert(paths.includes("Shared/nested/a.txt") && paths.includes("work/a.txt"));
  assert(!paths.some((x) => x.startsWith("work2/")));
  assert.equal(paths.length, new Set(paths).size);
  assert.equal((await rpc(smart, "download", { path: "work/a.txt" })).isError, true);
  const cap = await rpc(smart, "workspace", { action: "capabilities" });
  assert(cap.content[0].text.includes("file_read"));
  if (runCli) {
    assert.equal(cli(read, "action").policy.confirm, false);
    assert(cli(legacy, "ls", "work", "--json"));
    const cmd = { action: "file_move", args: { path: "work/a.txt", to: "work/renamed.txt" }, dryRun: true };
    const mcp = JSON.parse((await rpc(smart, "workspace", cmd)).content[0].text);
    const api = await post(smart, cmd);
    const preview = cli(smart, "action", "file_move", JSON.stringify(cmd.args), "--dry-run");
    assert.deepEqual(mcp, api);
    assert.deepEqual(preview, api);
  }
  console.log("Legacy, policy boundaries, MCP and CLI passed");
  const content = { action: "file_read", args: { path: "work/a.txt", purpose: "summarize" } };
  const pending = await post(smart, content);
  assert.equal(pending.state, "pending");
  assert.equal((await owner({ action: "pending" })).items.length, 1);
  await post(smart, { action: "approve", id: pending.id, selected: [0] }, 400);
  await post(read, { action: "job", id: pending.id }, 404);
  await owner({ action: "approve", id: pending.id, selected: [0] });
  const consume = { action: "job", id: pending.id, consume: true };
  assert.equal(Buffer.from(result(await post(smart, consume)).content, "base64").toString(), "first");
  assert(!JSON.stringify(await post(smart, consume)).includes("Zmlyc3Q="));
  const denied = await post(smart, content);
  await owner({ action: "deny", id: denied.id });
  assert.equal((await post(smart, { action: "job", id: denied.id, consume: true })).state, "denied");
  const stale = await post(smart, content);
  await upload(legacy, "work", "second");
  await owner({ action: "approve", id: stale.id, selected: [0] });
  assert.equal((await post(smart, { action: "job", id: stale.id, consume: true })).results[0].status, 409);
  const items = ["one", "two"].map((name) => ({
    action: "file_upload",
    args: { path: "work/" + name, content: name },
  }));
  const batch = { action: "batch", items, requestId: "unique" };
  await post(smart, { action: "batch", items: [items[0], content] }, 400);
  const preview = await post(smart, { ...batch, dryRun: true });
  const submitted = await post(smart, { ...batch, revision: preview.revision });
  assert.equal((await post(smart, batch)).id, submitted.id);
  await post(smart, { ...batch, items: [items[1]] }, 409);
  await owner({ action: "approve", id: submitted.id, selected: [1] });
  const done = await post(smart, batch);
  assert(done.results[0].skipped && done.results[1].ok);
  assert((await action(smart, "job_list")).items.some((j) => j.id === done.id));
  await send(read, "/api/download?path=work/one", undefined, 404);
  assert.equal(await send(read, "/api/download?path=work/two"), "two");
  console.log("Review, stale versions, jobs and replay passed");
  const file = "work/a.txt";
  const version = (await action(direct, "history_list", { path: file })).versions[0];
  assert(version);
  const diff = result(
    await action(direct, "history_diff", { path: file, id: version.id, purpose: "compare" }),
  );
  assert.equal(diff.changes[0].archived, "first");
  result(await action(direct, "history_restore", { path: file, id: version.id }));
  assert.equal(await send(read, "/api/download?path=work/a.txt"), "first");
  const added = result(await action(direct, "bookmark_add", { url: "https://example.org", title: "Doc" }));
  const found = await action(direct, "find", { query: "Doc" });
  assert.equal(found.bookmarks.items[0].id, added.id);
  result(
    await action(direct, "bookmark_edit", {
      ids: [added.id],
      tags: ["team"],
      version: found.bookmarks.version,
    }),
  );
  assert.equal((await action(direct, "bookmark_report")).tags.team, 1);
  const collection = result(
    await action(direct, "collection_create", { title: "Set", add: [{ kind: "file", key: file }] }),
  );
  const group = await action(direct, "collection_get", { id: collection.id });
  const publication = result(
    await action(direct, "collection_publish", {
      id: collection.id,
      title: "Selection",
      selection: [group.items[0].id],
    }),
  );
  assert(publication.url);
  result(await action(direct, "collection_revoke", { id: collection.id }));
  console.log("History, bookmarks and collections passed");
  const share = result(await action(direct, "share_new", { path: file, expiresInHours: 12 }));
  const links = await action(direct, "share_links", { days: 1 });
  assert(!JSON.stringify(links).includes(share.token));
  const id = links[0].id;
  result(await action(direct, "share_limit", { id, limit: 4 }));
  result(await action(direct, "share_renew", { id }));
  assert.equal((await action(direct, "share_links", { days: 1 })).length, 0);
  result(await action(direct, "share_stop", { id }));
  result(await action(direct, "collect_new", { path: "work" }));
  const inbox = (await action(direct, "collect_links"))[0];
  result(await action(direct, "collect_disable", { id: inbox.id }));
  const m = result(await action(direct, "schedule_create", { event: "received", intervalMinutes: 5 }));
  await post(direct, { action: "schedule_tick", dryRun: true });
  assert(!(await action(direct, "schedule_list"))[0].last);
  const tick = await rpc(direct, "workspace", { action: "schedule_tick", args: { id: m.id } });
  assert.equal(JSON.parse(tick.content[0].text)[0].last.count, 0);
  assert.deepEqual(await action(direct, "schedule_tick"), JSON.parse(tick.content[0].text));
  result(await action(direct, "schedule_control", { id: m.id, paused: true }));
  assert((await action(direct, "schedule_list", { timeZone: "Asia/Shanghai" }))[0].paused);
  result(await action(direct, "schedule_control", { id: m.id, paused: false }));
  result(await action(direct, "schedule_cancel", { id: m.id }));
  result(await action(direct, "file_move", { path: "work/two", to: "work/new" }));
  result(await action(direct, "file_delete", { path: "work/new" }));
  const trash = await action(direct, "trash_entries");
  result(await action(direct, "trash_recover", { id: trash[0].trashKey }));
  assert.equal(await send(read, "/api/download?path=work/new"), "two");
  const report = await action(direct, "storage_report", { path: "work" });
  assert(report.largest.length >= 2);
  assert.equal((await action(direct, "bookmark_duplicates")).items.length, 0);
  assert(
    result(await action(direct, "bookmark_read", { id: added.id, purpose: "inspect" })).url.startsWith(
      "https://example.org",
    ),
  );
  assert((await action(direct, "collection_list")).items.some((x) => x.id === group.id));
  result(
    await action(direct, "collection_add", { id: group.id, add: [{ kind: "file", key: "work/new" }] }),
  );
  assert.equal((await action(direct, "collection_get", { id: group.id })).count, 2);
  await send(legacy, "/api/upload?path=work", "image bytes", 201, "POST", {
    "Content-Type": "image/png",
    "X-File-Name": "demo.png",
  });
  const img = result(await action(direct, "image_publish", { path: "work/demo.png" }));
  assert.equal((await action(direct, "image_stats")).count, 1);
  result(await action(direct, "image_rename", { id: img.id, name: "preview.png" }));
  result(await action(direct, "image_remove", { id: img.id }));
  assert.equal((await action(direct, "image_stats")).count, 0);
  assert.equal((await action(direct, "site_check", { slug: "demo" })).exists, false);
  result(await action(direct, "site_deploy", { slug: "demo", path: "work" }));
  assert.equal((await action(direct, "site_stats")).sites[0].slug, "demo");
  result(await action(direct, "site_remove", { slug: "demo" }));
  const blocked = await post(smart, content);
  await send(admin, "/api/keys?id=" + smartKey.id, undefined, 204, "DELETE");
  await post(admin, { action: "approve", id: blocked.id, selected: [0] }, 403);
  await action(smart, "capabilities", {}, 401);
  console.log("Shares, collection inbox, schedules, move, trash and revocation passed");
}
