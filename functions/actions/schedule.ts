import { INTERNAL_PREFIX, KEYS_PREFIX, sha256Hex, validStoredKey, type StoredApiKey } from "../api/_apikey";
import { withStorageQuota } from "../_storage";
import { loadFeatureFlags } from "../_flags";
import type { Env } from "../../worker/http";
import { check, Failure, definition, prepare, query, taskId, text, type Runtime } from "./base";
import { listLinks } from "./links";

const prefix = INTERNAL_PREFIX + "actions/schedules/";
type Monitor = {
  id: string;
  keyId: string;
  event: "expiring" | "received";
  interval: number;
  next: number;
  paused: boolean;
  notify: boolean;
  destination?: string;
  runs?: { id: string; at: number; count: number; status: string }[];
  baseline?: Record<string, number>;
  last?: { id: string; at: number; count: number; status: string };
  pending?: { id: string; at: number; count: number; attempts: number };
};
const keyOf = (m: Monitor) => prefix + m.keyId + "/" + m.id;
async function save(r: Runtime, m: Monitor, etag?: string) {
  if (m.last && m.runs?.[0]?.id !== m.last.id) m.runs = [m.last, ...(m.runs ?? [])].slice(0, 20);
  else if (m.last && m.runs) m.runs[0] = m.last;
  const obj = await r.ctx.env.BUCKET.put(keyOf(m), JSON.stringify(m), {
    onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" },
  });
  check(obj, "Schedule changed", 409);
  return obj.etag;
}
function hook(env: Env) {
  check(env.ACTION_WEBHOOK_URL, "Instance webhook is not configured", 409);
  const url = new URL(env.ACTION_WEBHOOK_URL);
  check(url.protocol === "https:" && !url.username && !url.password, "Webhook must use HTTPS");
  return url;
}
function view(m: Monitor) {
  const { id, event, interval, next, paused, notify, last, pending } = m;
  return {
    id,
    event,
    intervalMinutes: interval,
    next,
    paused,
    notify,
    last,
    runs: m.runs,
    retryAttempts: pending?.attempts,
  };
}
async function counts(r: Runtime) {
  return Object.fromEntries(
    (await listLinks(r, {}, true)).map((x) => [x.id, Number((x.usage as { files: number }).files)]),
  ) as Record<string, number>;
}
async function tick(r: Runtime, current: Monitor, etag: string, now: number) {
  if (current.paused || current.next > now) return view(current);
  // Counting is read-only. Concurrent ticks can count, but only the ETag winner can commit or send.
  const m: Monitor = {
    ...current,
    runs: current.runs?.slice(),
    pending: current.pending && { ...current.pending },
  };
  let confirmed = current;
  const next = m.next + (1 + Math.floor((now - m.next) / (m.interval * 60000))) * m.interval * 60000;
  try {
    if (!m.pending) {
      let count = 0;
      if (m.event === "expiring") count = (await listLinks(r, { days: 7 }, false)).length;
      else {
        const current = await counts(r);
        for (const [id, n] of Object.entries(current)) count += Math.max(0, n - (m.baseline?.[id] ?? 0));
        m.baseline = current;
      }
      m.pending = { id: taskId(), at: now, count, attempts: 0 };
    }
    const { id, at, count } = m.pending;
    if (m.notify && (count > 0 || m.event === "expiring")) {
      const url = hook(r.ctx.env);
      if (m.destination !== (await sha256Hex(url.href))) {
        m.paused = true;
        m.last = { id, at, count, status: "destination_changed" };
        await save(r, m, etag);
        return view(m);
      }
      // Persist the lease and the retry ID together before the first network side effect.
      m.next = Math.max(now, Date.now()) + 300000;
      m.pending.attempts++;
      const durable = await save(r, m, etag);
      confirmed = { ...m, runs: m.runs?.slice() };
      try {
        const res = await fetch(url, {
          method: "POST",
          // Older Workers reject redirect: "error" before sending. Leave 3xx
          // responses to the res.ok check and never forward the event.
          redirect: "manual",
          signal: AbortSignal.timeout(8000),
          headers: { "Content-Type": "application/json", "Idempotency-Key": id },
          body: JSON.stringify({ id, event: m.event, at, count, status: "complete" }),
        });
        await res.body?.cancel();
        check(res.ok, "Delivery failed", 502);
      } catch {
        m.last = { id, at, count, status: "delivery_failed" };
        m.next = now + Math.min(3600000, 60000 * 2 ** Math.min(6, m.pending.attempts));
        if (m.pending.attempts >= 5) m.paused = true;
        await save(r, m, durable);
        return view(m);
      }
      m.last = { id, at, count, status: "sent" };
      delete m.pending;
      m.next = next;
      await save(r, m, durable);
    } else {
      m.last = { id, at, count, status: "complete" };
      delete m.pending;
      m.next = next;
      await save(r, m, etag);
    }
    return view(m);
  } catch {
    return { ...view(confirmed), status: "retry_later" };
  }
}

async function list(r: Runtime, run: boolean, id?: unknown) {
  const bucket = r.ctx.env.BUCKET;
  const scope = prefix + r.key.id + "/";
  if (id !== undefined) check(/^[a-f0-9-]{36}$/.test(text(id)));
  const objects =
    id === undefined ? (await bucket.list({ prefix: scope, limit: 50 })).objects : [{ key: scope + id }];
  const result = [];
  for (const item of objects) {
    const obj = await bucket.get(item.key);
    if (id !== undefined) check(obj, "Missing monitor", 404);
    if (!obj) continue;
    const m = await obj.json<Monitor>();
    check(m.keyId === r.key.id && keyOf(m) === item.key);
    result.push(run ? await tick(r, m, obj.etag, Date.now()) : view(m));
  }
  return result;
}
export const scheduleActions = {
  schedule_create: definition(
    "write",
    ["read", "share", "modify"],
    "event: expiring|received, intervalMinutes (5–10080), firstRun? ISO, notify? (instance webhook)",
    async (r, p) => {
      check(r.key.policy, "Requires an explicit policy", 403);
      const interval = Number(p.intervalMinutes),
        event = p.event,
        notify = p.notify === true;
      check(
        Number.isSafeInteger(interval) &&
          interval >= 5 &&
          interval <= 10080 &&
          (event === "expiring" || event === "received"),
      );
      const first = p.firstRun ? Date.parse(text(p.firstRun)) : 0;
      check(Number.isFinite(first));
      const target = notify ? hook(r.ctx.env).origin : null;
      const destination = notify ? await sha256Hex(hook(r.ctx.env).href) : undefined;
      return prepare(
        { event, interval, first, notify, target },
        async () => {
          const existing = await list(r, false);
          check(existing.length < 50, "At most 50 monitors per key", 409);
          const m: Monitor = {
            id: taskId(),
            keyId: r.key.id,
            interval,
            event,
            notify,
            destination,
            next: first || Date.now(),
            paused: false,
            baseline: event === "received" ? await counts(r) : undefined,
          };
          await save(r, m);
          return view(m);
        },
        destination,
      );
    },
  ),
  schedule_list: query(
    "id?, timeZone? (IANA); list monitors and last 20 runs",
    async (r, p) => {
      const timeZone = text(p.timeZone ?? "UTC");
      let formatter: Intl.DateTimeFormat;
      try {
        formatter = new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "short", timeStyle: "medium" });
      } catch {
        throw new Failure(400, "Invalid time zone");
      }
      return (await list(r, false, p.id)).map((m) => ({ ...m, timeZone, nextLocal: formatter.format(m.next) }));
    },
    ["read", "share"],
  ),
  schedule_tick: query(
    "id? Run one due monitor by ID or all due monitors for this key",
    (r, p) => list(r, true, p.id),
    ["read", "share"],
  ),
  schedule_control: definition(
    "write",
    ["read", "share", "modify"],
    "id, paused (boolean); resume retries with paused=false",
    async (r, p) => {
      const id = text(p.id);
      check(/^[a-f0-9-]{36}$/.test(id) && typeof p.paused === "boolean");
      const obj = await r.ctx.env.BUCKET.get(prefix + r.key.id + "/" + id);
      check(obj, "Missing monitor", 404);
      const m = await obj.json<Monitor>();
      check(m.keyId === r.key.id);
      return prepare(
        { id, paused: p.paused },
        async () => {
          m.paused = p.paused === true;
          if (!m.paused) {
            m.next = Date.now();
            if (m.pending) m.pending.attempts = 0;
          }
          await save(r, m, obj.etag);
          return view(m);
        },
        obj.etag,
      );
    },
  ),
  schedule_cancel: definition("delete", ["delete", "share"], "id", async (r, p) => {
    const id = text(p.id);
    check(/^[a-f0-9-]{36}$/.test(id));
    const where = prefix + r.key.id + "/" + id;
    const obj = await r.ctx.env.BUCKET.get(where);
    check(obj, "Missing monitor", 404);
    return prepare(
      { id },
      async () => {
        await r.ctx.env.BUCKET.delete(where);
        return { canceled: true };
      },
      obj.etag,
    );
  }),
};

export async function runSchedules(env: Env, now = Date.now()) {
  if (!(await loadFeatureFlags(env.BUCKET)).apiKey) return;
  const request = new Request("https://davflare.invalid/api/actions");
  // Monitor writes must update D1 too, or the quota ledger invalidates the entire index.
  const { bucket } = withStorageQuota(env.BUCKET, request, undefined, undefined, undefined, env.FILE_INDEX);
  env = { ...env, BUCKET: bucket };
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix, limit: 100, cursor });
    for (const item of page.objects) {
      const obj = await env.BUCKET.get(item.key);
      if (!obj) continue;
      const m = await obj.json<Monitor>();
      if (m.paused || m.next > now) continue;
      const key = await (await env.BUCKET.get(KEYS_PREFIX + m.keyId + ".json"))?.json<StoredApiKey>();
      if (
        !key?.policy ||
        key.id !== m.keyId ||
        !validStoredKey(key, env.WEBDAV_USERNAME) ||
        !key.policy.permissions.includes("read") ||
        !key.policy.permissions.includes("share")
      )
        continue;
      const ctx = {
        env,
        params: {},
        data: {},
        request,
      };
      try {
        await tick({ ctx, key }, m, obj.etag, now);
      } catch {
        console.warn("Monitor changed during scheduled run");
      }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}
