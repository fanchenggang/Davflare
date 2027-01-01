// @vitest-environment node
// @ts-expect-error Shared black-box HTTP checks are also run directly by Node against Wrangler.
import { verifyActions } from "../../../scripts/test-actions.mjs";
import { afterEach, expect, test, vi } from "vitest";
import { InMemoryBucket } from "../testInMemoryBucket";
import { handleRequest } from "../../../worker";
import { runSchedules } from "../../../functions/actions/schedule";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { fileIndexStatus } from "../../../functions/_storage";
import { INTERNAL_PREFIX, KEYS_PREFIX } from "../../../functions/api/_apikey";
import { DEFAULT_FEATURE_FLAGS, saveFeatureFlags } from "../../../functions/_flags";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
test("the same HTTP contract passes against the Worker and local Wrangler", async () => {
  const env = {
    BUCKET: new InMemoryBucket().asBucket(),
    HISTORY: new InMemoryBucket().asBucket(),
    WEBDAV_USERNAME: "test",
    WEBDAV_PASSWORD: "local",
    SITES_HOST: "sites.e2e.test",
  };
  await verifyActions(
    { BASE: "http://127.0.0.1:8788", WEBDAV_USER: "test", WEBDAV_PASS: "local" },
    (url: string, init: RequestInit) =>
      handleRequest(new Request(url, init), env, async () => new Response(null, { status: 404 })),
  );
});

async function setup(confirm = true) {
  const bucket = new InMemoryBucket();
  const env = {
    BUCKET: bucket.asBucket(),
    WEBDAV_USERNAME: "test",
    WEBDAV_PASSWORD: "temporary",
    BOOKMARK_CHECK_HOSTS: "allowed.invalid",
    ACTION_WEBHOOK_URL: "https://sink.invalid/private",
  };
  const owner = "Basic " + btoa("test:temporary");
  async function request(auth: string, body: unknown, path = "/api/actions") {
    const request = new Request("https://drive.invalid" + path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { Authorization: auth, "X-Davflare-UI": "1", "Content-Type": "application/json" },
    });
    return handleRequest(request, env, async () => new Response(null, { status: 404 }));
  }
  const key = (await (
    await request(
      owner,
      {
        policyName: "QA",
        policy: {
          directories: ["work"],
          confirm,
          permissions: ["read", "upload", "delete", "modify", "share"],
        },
      },
      "/api/keys",
    )
  ).json()) as { id: string; key: string };
  const send = (body: unknown) => request("Bearer " + key.key, body);
  const approve = (id: string, selected = [0]) => request(owner, { action: "approve", id, selected });
  const create = (path: string) => send({ action: "folder_create", args: { path } });
  return { env, bucket, send, approve, create, key, request, owner };
}

test("pending work expires and cannot be approved after switching owner, disabling keys or revocation", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const { send, approve, create, key, env, bucket } = await setup();
  const { id } = (await (await create("work/approved")).json()) as { id: string };
  env.WEBDAV_USERNAME = "changed";
  expect((await send({ action: "capabilities" })).status).toBe(403);
  env.WEBDAV_USERNAME = "test";
  await saveFeatureFlags(env.BUCKET, { ...DEFAULT_FEATURE_FLAGS, apiKey: false });
  expect((await approve(id)).status).toBe(403);
  await saveFeatureFlags(env.BUCKET, DEFAULT_FEATURE_FLAGS);
  vi.advanceTimersByTime(901000);
  expect((await approve(id)).status).toBe(409);
  expect(await (await send({ action: "job", id })).json()).toMatchObject({ state: "expired" });
  const fresh = (await (await create("work/blocked")).json()) as { id: string };
  await bucket.delete(KEYS_PREFIX + key.id + ".json");
  expect((await approve(fresh.id)).status).toBe(403);
  expect(await bucket.head("work/approved")).toBeNull();
  expect(await bucket.head("work/blocked")).toBeNull();
});

test("retry only stages failed rows and rechecks mutated files", async () => {
  const { send, approve, bucket } = await setup();
  bucket.seed([{ key: "work/source", body: "v1" }]);
  const items = [
    { action: "file_move", args: { path: "work/source", to: "work/moved" } },
    { action: "file_upload", args: { path: "work/new", content: "ok" } },
  ];
  const { id } = (await (await send({ action: "batch", items })).json()) as { id: string };
  await bucket.put("work/source", "v2");
  const approval = await (await approve(id, [0, 1])).json();
  expect(approval).toMatchObject({ results: [{ ok: false, status: 409 }, { ok: true }] });
  const retry = (await (await send({ action: "retry", args: { id, items } })).json()) as {
    id: string;
    items: unknown[];
  };
  expect(retry.items).toHaveLength(1);
  expect(await bucket.head("work/moved")).toBeNull();
  expect((await approve(retry.id)).ok).toBe(true);
  expect(await (await bucket.get("work/moved"))?.text()).toBe("v2");
  expect((await approve(id)).status).toBe(409);
});

test("targeted ticks skip unrelated monitors and persist the lease with the event before delivery", async () => {
  const { send, bucket, key } = await setup(false);
  async function create(notify: boolean) {
    const response = await send({
      action: "schedule_create",
      args: { event: "expiring", intervalMinutes: 5, notify },
    });
    const job = (await response.json()) as { results: { value: { id: string } }[] };
    return job.results[0].value.id;
  }
  const id = await create(true);
  const other = await create(false);
  const path = INTERNAL_PREFIX + "actions/schedules/" + key.id + "/";
  const writes = vi.spyOn(bucket, "put");
  const monitorWrites = () => writes.mock.calls.filter(([k]) => k.startsWith(path)).map(([k]) => k);
  const leases: { next: number }[] = [];
  const post = vi.fn(async () => {
    leases.push(await (await bucket.get(path + id))!.json<{ next: number }>());
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal("fetch", post);
  const tick = (id: unknown) => send({ action: "schedule_tick", args: { id } });
  for (const bad of ["", null, "../other", 1]) expect((await tick(bad)).status).toBe(400);
  expect((await tick(crypto.randomUUID())).status).toBe(404);
  expect(monitorWrites()).toEqual([]);
  const before = Date.now();
  const rows = (await (await tick(id)).json()) as { last: { id: string } }[];
  expect(rows).toMatchObject([{ id, last: { status: "sent" } }]);
  expect(leases).toMatchObject([{ pending: { id: rows[0].last.id, attempts: 1 } }]);
  expect(leases[0].next).toBeGreaterThanOrEqual(before + 300000);
  expect(monitorWrites()).toEqual([path + id, path + id]);
  const listed = await send({ action: "schedule_list", args: { id: other } });
  expect(await listed.json()).toMatchObject([{ id: other }]);
  expect(await (await tick(other)).json()).toMatchObject([{ id: other, last: { status: "complete" } }]);
  expect(monitorWrites()).toEqual([path + id, path + id, path + other]);
  expect(post).toHaveBeenCalledTimes(1);
});

test("a native and an external tick racing for the same event only deliver once", async () => {
  const { send, env } = await setup(false);
  const post = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", post);
  await send({ action: "schedule_create", args: { event: "expiring", intervalMinutes: 5, notify: true } });
  await Promise.all([runSchedules(env), send({ action: "schedule_tick" })]);
  expect(post).toHaveBeenCalledTimes(1);
  expect(await (await send({ action: "schedule_list" })).json()).toMatchObject([
    { last: { status: "sent" }, runs: [{ status: "sent" }] },
  ]);
});

test("a failed result write leaves the durable lease and never reports an unconfirmed delivery", async () => {
  const { send, env, bucket } = await setup(false);
  await send({ action: "schedule_create", args: { event: "expiring", intervalMinutes: 5, notify: true } });
  const post = vi.fn().mockImplementationOnce(async () => {
    vi.spyOn(bucket, "put").mockRejectedValueOnce(new Error("storage unavailable"));
    return new Response(null, { status: 204 });
  }).mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", post);
  const first = await (await send({ action: "schedule_tick" })).json();
  expect(first).toMatchObject([{ status: "retry_later", retryAttempts: 1 }]);
  expect(first).not.toMatchObject([{ last: { status: "sent" } }]);
  await send({ action: "schedule_tick" });
  expect(post).toHaveBeenCalledTimes(1);
  await runSchedules(env, Date.now() + 301000);
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[1][1].body).toBe(post.mock.calls[0][1].body);
});

test("native and external ticks share leases, retry the same notification and stop on key revocation", async () => {
  const { send, env, bucket, key } = await setup(false);
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  const created = await send({
    action: "schedule_create",
    args: { event: "expiring", intervalMinutes: 5, notify: true },
  });
  expect(await created.json()).toMatchObject({ results: [{ ok: true }] });
  const now = Date.now() + 100;
  await runSchedules(env, now);
  await send({ action: "schedule_tick" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await runSchedules(env, now + 300000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const [first, second] = fetchMock.mock.calls.map((c) => c[1]);
  expect(first.body).toBe(second.body);
  expect(first.headers["Idempotency-Key"]).toBe(second.headers["Idempotency-Key"]);
  expect(Object.keys(JSON.parse(first.body)).sort()).toEqual(["at", "count", "event", "id", "status"]);
  expect(await (await send({ action: "schedule_list" })).json()).toMatchObject([
    { last: { status: "sent" } },
  ]);
  await bucket.delete(KEYS_PREFIX + key.id + ".json");
  await runSchedules(env, now + 900000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("native schedule writes keep the D1 generation and monitor metadata current", async () => {
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port: 0,
      modules: true,
      script: "export default { fetch(){return new Response()} }",
      compatibilityDate: "2024-06-20",
      d1Databases: ["schedules"],
    }),
  );
  try {
    const { send, env, key } = await setup(false);
    const db = (await runtime.getD1Database("schedules")) as unknown as D1Database;
    const indexed = { ...env, FILE_INDEX: db };
    const created = await send({
      action: "schedule_create",
      args: { event: "expiring", intervalMinutes: 60, notify: false },
    });
    const { results } = (await created.json()) as { results: { value: { id: string } }[] };
    const path = INTERNAL_PREFIX + "actions/schedules/" + key.id + "/" + results[0].value.id;
    const before = await fileIndexStatus(indexed);
    expect(before?.phase).toBe("ready");
    const size = (await env.BUCKET.head(path))!.size;

    await runSchedules(indexed, Date.now() + 100);

    const updated = (await env.BUCKET.head(path))!.size;
    expect(updated).toBeGreaterThan(size);
    expect((await fileIndexStatus(indexed))?.generation).toBe(before!.generation);
    expect(await db.prepare("SELECT size FROM df_files WHERE key=?").bind(path).first("size")).toBe(updated);
  } finally {
    await runtime.dispose();
  }
});

test("webhook redirects are rejected without forwarding the event to another origin", async () => {
  const { send, env } = await setup(false);
  const post = vi.fn().mockResolvedValue(Response.redirect("https://other.invalid/", 307));
  vi.stubGlobal("fetch", post);
  await send({
    action: "schedule_create",
    args: { event: "expiring", intervalMinutes: 5, notify: true },
  });
  await runSchedules(env, Date.now() + 100);
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(
    new URL(env.ACTION_WEBHOOK_URL),
    expect.objectContaining({ method: "POST", redirect: "manual" }),
  );
  expect(await (await send({ action: "schedule_list" })).json()).toMatchObject([
    { last: { status: "delivery_failed" }, retryAttempts: 1 },
  ]);
});

test("empty or invalid grants and direct changes cannot bypass review", async () => {
  const { request, owner, send } = await setup();
  for (const directories of [[], ["x/../work"], ["work/_$flaredrive$"], "work"]) {
    expect(
      (
        await request(
          owner,
          { name: "bad", policy: { directories, permissions: ["read"], confirm: true } },
          "/api/keys",
        )
      ).status,
    ).toBe(400);
  }
  expect((await send({ action: "file_read", args: { path: "work2/a", purpose: "check" } })).status).toBe(
    403,
  );
  expect((await send({ action: "file_move", args: { path: "work/a", to: "outside/a" } })).status).toBe(403);
  expect((await send({ action: "site_check", args: { slug: "demo" } })).status).toBe(403);
  expect((await send({ action: "job", dryRun: true, consume: true })).status).toBe(400);
});

test("bookmark checks need an allowed host, never follow redirects and do not remove inaccessible links", async () => {
  const { send } = await setup(false);
  const mock = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response(null, { status: 302 }))
    .mockRejectedValueOnce(Error("timeout"));
  vi.stubGlobal("fetch", mock);
  const add = async (url: string) => {
    const data = (await (
      await send({ action: "bookmark_add", args: { library: "work", title: "Check", url } })
    ).json()) as { results: { value: { id: string } }[] };
    return data.results[0].value.id;
  };
  const check = (id: string) => send({ action: "bookmark_check", args: { library: "work", ids: [id] } });
  expect((await check(await add("https://blocked.invalid/"))).status).toBe(403);
  expect(mock).not.toHaveBeenCalled();
  const safe = await add("https://allowed.invalid/guide?private=1");
  for (const status of ["missing", "restricted", "redirect", "unreachable"]) {
    expect(await (await check(safe)).json()).toMatchObject({ results: [{ value: [{ status }] }] });
  }
  expect(mock.mock.calls.every(([, opts]) => opts.method === "HEAD" && opts.redirect === "manual")).toBe(
    true,
  );
  const after = (await (
    await send({ action: "find", args: { source: "bookmarks", library: "work" } })
  ).json()) as { bookmarks: { items: unknown[] } };
  expect(after.bookmarks.items).toHaveLength(2);
});
test("preview explains occupied destinations and rejects duplicate targets without moving anything", async () => {
  const { send, bucket } = await setup(false);
  bucket.seed([
    { key: "work/a", body: "A" },
    { key: "work/b", body: "B" },
  ]);
  const preview = (to: string) =>
    send({
      action: "batch",
      dryRun: true,
      items: ["a", "b"].map((name) => ({ action: "file_move", args: { path: "work/" + name, to } })),
    });
  expect(await (await preview("work/a")).json()).toMatchObject({ conflicts: [{ index: 0 }, { index: 1 }] });
  expect(await (await preview("work/c")).json()).toMatchObject({ conflicts: [{ index: 1 }] });
  expect(await bucket.head("work/c")).toBeNull();
});
