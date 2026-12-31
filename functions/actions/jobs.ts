import type { Env, RequestContext } from "../../worker/http";
import {
  authorizeApiKey,
  touchLastUsed,
  isCollectionObject,
  INTERNAL_PREFIX,
  KEYS_PREFIX,
  sha256Hex,
  verifyBasicAuth,
  validStoredKey,
  type StoredApiKey,
} from "../api/_apikey";
import { permits, validPath } from "../../shared/keyPolicy";
import { loadFeatureFlags } from "../_flags";
import { storageContext } from "../_storage";
import { fileActions } from "./files";
import { groupActions } from "./groups";
import { linkActions } from "./links";
import { mediaActions } from "./media";
import { scheduleActions } from "./schedule";
import {
  check,
  path,
  params,
  problem,
  taskId,
  text,
  type Definition,
  type Kind,
  type Params,
  type Runtime,
} from "./base";

export const actions: Record<string, Definition> = {
  ...fileActions,
  ...groupActions,
  ...linkActions,
  ...mediaActions,
  ...scheduleActions,
};
type Context = RequestContext<Env>;
type Plan = { action: string; args: Params; summary: Params; stamp: string };
type Job = {
  id: string;
  owner: string;
  keyId: string;
  keyName: string;
  created: number;
  expires: number;
  kind: Kind;
  fingerprint: string;
  state: "pending" | "approved" | "running" | "done" | "denied" | "expired";
  plans: Plan[];
  selected: number[];
  results?: unknown[];
};
const prefix = INTERNAL_PREFIX + "actions/jobs/";
const privateJSON = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
const idPattern = /^[a-f0-9-]{36}$|^[a-f0-9]{64}$/;
async function loadJob(ctx: Context, id: unknown) {
  check(typeof id === "string" && idPattern.test(id));
  const obj = await ctx.env.BUCKET.get(prefix + id);
  check(obj, "Unknown job", 404);
  const job = await obj.json<Job>();
  check(job.owner === ctx.env.WEBDAV_USERNAME, "Unknown job", 404);
  if (["pending", "approved"].includes(job.state) && job.expires <= Date.now()) job.state = "expired";
  return { job, etag: obj.etag };
}
async function save(ctx: Context, job: Job, etag?: string) {
  const obj = await ctx.env.BUCKET.put(prefix + job.id, JSON.stringify(job), {
    onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "application/json" },
    customMetadata: {
      state: job.state,
      keyId: job.keyId,
      created: String(job.created),
      expires: String(job.expires),
      kind: job.kind,
    },
  });
  check(obj, "Job changed. Query its status.", 409);
  return obj.etag;
}
function publicJob(j: Job, owner = false) {
  return {
    id: j.id,
    keyName: j.keyName,
    ...(owner ? { keyId: j.keyId } : {}),
    state: j.state,
    created: j.created,
    expires: j.expires,
    kind: j.kind,
    items: j.plans.map((x) => ({ action: x.action, summary: x.summary })),
    selected: j.selected,
    ...(owner ? {} : { results: j.results }),
    ...(j.state === "pending" ? { review: "Open Account → API keys → Pending requests in Davflare" } : {}),
  };
}
async function active(ctx: Context, keyId: string) {
  const item = await ctx.env.BUCKET.get(KEYS_PREFIX + keyId + ".json");
  const key = await item?.json<StoredApiKey>();
  check(
    key &&
      key.id === keyId &&
      validStoredKey(key, ctx.env.WEBDAV_USERNAME) &&
      (await loadFeatureFlags(ctx.env.BUCKET)).apiKey,
    "Key expired, revoked or disabled",
    403,
  );
  return key;
}
function allowed(r: Runtime, action: string) {
  if (action.startsWith("schedule_") || action === "bookmark_check")
    check(r.key.policy, "Requires a policy key", 403);
  const d = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : undefined;
  check(d, "Unknown action", 400);
  check(
    d.rights.every((right) => permits(r.key.policy, right)),
    "Missing operation permission",
    403,
  );
  return d;
}
async function stage(r: Runtime, raw: unknown) {
  const item = params(raw),
    action = text(item.action),
    args = params(item.args ?? {});
  const def = allowed(r, action);
  const prepared = await def.prepare(r, args);
  const stamp = await sha256Hex(JSON.stringify([prepared.summary, prepared.version]));
  const targets = [args.path, args.to, args.library, prepared.summary.originalKey];
  const publishing =
    def.kind === "write" &&
    targets.some((x) => typeof x === "string" && (x === "sites" || x.startsWith("sites/")));
  if (publishing)
    check(
      permits(r.key.policy, "publish") && permits(r.key.policy, "read"),
      "Publishing requires read and publish",
      403,
    );
  return {
    plan: { action, args, stamp, summary: prepared.summary },
    kind: publishing ? ("publish" as const) : def.kind,
    prepared,
  };
}

async function execute(ctx: Context, job: Job, etag: string) {
  check(job.expires > Date.now(), "Approval expired", 410);
  job.state = "running";
  const lock = await save(ctx, job, etag);
  const results: unknown[] = [];
  for (const [index, pl] of job.plans.entries()) {
    if (!job.selected.includes(index)) {
      results.push({ index, skipped: true });
      continue;
    }
    try {
      check(job.expires > Date.now(), "Approval expired", 410);
      const key = await active(ctx, job.keyId);
      const next = await stage({ ctx, key }, pl);
      check(job.kind === next.kind && pl.stamp === next.plan.stamp, "Changed since preview", 409);
      results.push({ index, ok: true, value: await next.prepared.run() });
    } catch (e) {
      results.push({ index, ok: false, ...problem(e) });
    }
  }
  job.state = "done";
  // Persist per-item status, never the returned bytes or a bookmark's private notes.
  job.results =
    job.kind === "content"
      ? results.map((result, index) =>
          (result as { ok?: boolean }).ok ? { index, consumed: true } : result,
        )
      : results;
  job.plans = job.plans.map((p) => ({ ...p, args: {} }));
  await save(ctx, job, lock);
  return { ...publicJob(job), results };
}
async function review(ctx: Context, p: Params) {
  check(ctx.request.headers.get("X-Davflare-UI") === "1", "Owner UI required", 403);
  if (p.action === "folders") {
    const prefix = p.folder ? path(p.folder) + "/" : "";
    const folders = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await ctx.env.BUCKET.list({
        prefix,
        cursor,
        delimiter: "/",
        include: ["customMetadata", "httpMetadata"],
      });
      for (const dir of page.delimitedPrefixes) folders.add(dir.slice(0, -1));
      for (const obj of page.objects) if (isCollectionObject(obj)) folders.add(obj.key);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return { items: [...folders].filter(validPath).sort() };
  }
  if (p.action === "pending") {
    let cursor: string | undefined;
    const items = [];
    do {
      const page = await ctx.env.BUCKET.list({ prefix, cursor, limit: 500, include: ["customMetadata"] });
      for (const item of page.objects) {
        if (item.customMetadata?.state !== "pending" || Number(item.customMetadata.expires) <= Date.now())
          continue;
        const j = await (await ctx.env.BUCKET.get(item.key))?.json<Job>();
        if (j && j.owner === ctx.env.WEBDAV_USERNAME && j.state === "pending" && j.expires > Date.now())
          items.push(publicJob(j, true));
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return { items: items.sort((a, b) => a.expires - b.expires) };
  }
  const { job, etag } = await loadJob(ctx, p.id);
  check(job.state === "pending", "Not pending", 409);
  check(!p.dryRun, "Review requests do not support dryRun");
  if (p.action === "deny") {
    job.state = "denied";
    job.plans.forEach((x) => (x.args = {}));
  } else {
    check(
      p.action === "approve" &&
        Array.isArray(p.selected) &&
        p.selected.length > 0 &&
        p.selected.every((n) => Number.isInteger(n) && n >= 0 && n < job.plans.length),
    );
    job.selected = [...new Set<number>(p.selected)];
    await active(ctx, job.keyId);
    if (job.kind !== "content") return execute(ctx, job, etag);
    job.state = "approved";
  }
  await save(ctx, job, etag);
  return publicJob(job, true);
}
async function run(r: Runtime, p: Params) {
  const { key, ctx } = r;
  check(validStoredKey(key, ctx.env.WEBDAV_USERNAME), "Key unavailable", 403);
  for (const name of ["dryRun", "consume"])
    check(p[name] === undefined || typeof p[name] === "boolean", "Expected boolean option");
  check(!(p.dryRun && p.consume), "Cannot consume in preview mode");
  check(
    p.revision === undefined || (typeof p.revision === "string" && /^[a-f0-9]{64}$/.test(p.revision)),
    "Invalid revision",
  );
  if (p.action === "capabilities") {
    const flags = await loadFeatureFlags(ctx.env.BUCKET);
    return {
      automation: {
        configuredWebhook: !!ctx.env.ACTION_WEBHOOK_URL,
        trigger: "Configure a Worker cron or run schedule_tick externally",
      },
      commands: ["capabilities", "batch", "job", "job_list", "retry"],
      policy: key.policy ?? "legacy",
      flags,
      history: !!ctx.env.HISTORY,
      actions: Object.entries(actions)
        .filter(
          ([name, d]) =>
            d.rights.every((right) => permits(key.policy, right)) &&
            (!name.startsWith("collection_") || key.policy) &&
            (!name.startsWith("history_") || (key.policy && ctx.env.HISTORY)) &&
            (!name.startsWith("image_") || (flags.imageHost && key.policy?.directories === "all")) &&
            (!name.startsWith("site_") || (flags.sites && key.policy?.directories === "all")) &&
            (!name.startsWith("schedule_") || key.policy) &&
            (name !== "bookmark_check" || (!!ctx.env.BOOKMARK_CHECK_HOSTS && !!key.policy)),
        )
        .map(([action, d]) => ({ action, kind: d.kind, usage: d.usage, requires: d.rights })),
    };
  }
  if (p.action === "job_list") {
    const args = params(p.args ?? {});
    const page = await ctx.env.BUCKET.list({
      prefix,
      limit: 100,
      cursor: args.cursor ? text(args.cursor) : undefined,
      include: ["customMetadata"],
    });
    const items = page.objects
      .filter((o) => o.customMetadata?.keyId === key.id)
      .map((o) => {
        const { created, expires, state, kind } = o.customMetadata!;
        return {
          id: o.key.slice(prefix.length),
          created: Number(created),
          kind,
          state:
            ["pending", "approved"].includes(state) && Number(expires) <= Date.now() ? "expired" : state,
        };
      });
    return { items, cursor: page.truncated ? page.cursor : null };
  }
  if (p.action === "job") {
    const { job, etag } = await loadJob(ctx, p.id);
    check(job.keyId === key.id, "Unknown job", 404);
    if (job.state === "approved" && p.consume === true) return execute(ctx, job, etag);
    return publicJob(job);
  }
  let raw = p.action === "batch" ? p.items : [p];
  if (p.action === "retry") {
    const { id, items } = params(p.args);
    const { job } = await loadJob(ctx, id);
    check(
      job.keyId === key.id && job.state === "done" && job.kind !== "content",
      "Cannot retry this job",
      409,
    );
    check(Array.isArray(items) && items.length === job.plans.length);
    const stamp = await sha256Hex(JSON.stringify(items.map((i) => [params(i).action, params(i).args])));
    check(stamp === job.fingerprint, "Resubmit original items in their original order", 409);
    raw = items.filter((_, i) => (job.results?.[i] as { ok?: boolean })?.ok === false);
    check(Array.isArray(raw) && raw.length, "No failed items to retry", 409);
  }
  check(Array.isArray(raw) && raw.length && raw.length <= 25, "Expected 1–25 items");
  check(new TextEncoder().encode(JSON.stringify(raw)).byteLength <= 65536, "Batch too large", 413);
  const fingerprint = await sha256Hex(JSON.stringify(raw.map((i) => [params(i).action, params(i).args])));
  const id =
    p.requestId === undefined ? taskId() : await sha256Hex(JSON.stringify([key.id, text(p.requestId)]));
  if (p.requestId !== undefined && !p.dryRun && (await ctx.env.BUCKET.head(prefix + id))) {
    const previous = (await loadJob(ctx, id)).job;
    check(
      previous.keyId === key.id && previous.fingerprint === fingerprint,
      "Request ID already used",
      409,
    );
    return publicJob(previous);
  }
  const plans: Plan[] = [];
  let kind: Kind | undefined;
  const blocked: { index: number; error: string; status: number }[] = [];
  for (const [index, item] of raw.entries()) {
    let staged;
    try {
      staged = await stage(r, item);
    } catch (error) {
      const reason = problem(error);
      if (!p.dryRun || p.action !== "batch" || reason.status !== 409) throw error;
      blocked.push({ index, ...reason });
      continue;
    }
    const type = staged.kind;
    check(!kind || type === kind, "Run different confirmation categories separately");
    kind = type;
    if (kind === "query") {
      check(raw.length === 1, "Queries run individually");
      return p.dryRun
        ? { kind, preview: [{ action: staged.plan.action, summary: {} }] }
        : staged.prepared.run();
    }
    plans.push(staged.plan);
  }
  if (blocked.length)
    return { conflicts: blocked, preview: raw.map((i) => ({ action: params(i).action })) };
  check(kind);
  if (kind === "content") check(plans.length <= 8, "Read at most 8 items per task");
  const preview = plans.map(({ action, summary }) => ({ action, summary }));
  const conflicts = plans.flatMap(({ action, summary }, index) => {
    const destination =
      action === "file_move" ? summary.to : action === "file_upload" ? summary.path : undefined;
    if (!destination) return [];
    const duplicate = plans
      .slice(0, index)
      .some(
        (x) =>
          (x.action === "file_move" ? x.summary.to : x.action === "file_upload" ? x.summary.path : null) ===
          destination,
      );
    return duplicate ? [{ index, destination, error: "Repeated destination" }] : [];
  });
  if (conflicts.length) {
    if (p.dryRun) return { preview, kind, conflicts };
    check(false, "Repeated destination", 409);
  }
  const revision = await sha256Hex(JSON.stringify([key.id, fingerprint, plans.map((x) => x.stamp)]));
  if (p.dryRun) return { preview, revision, kind };
  check(!p.revision || p.revision === revision, "Preview is stale", 409);
  const job: Job = {
    id,
    keyId: key.id,
    keyName: key.name,
    owner: ctx.env.WEBDAV_USERNAME,
    created: Date.now(),
    expires: Date.now() + 900000,
    kind,
    plans,
    state: key.policy?.confirm ? "pending" : "approved",
    fingerprint,
    selected: key.policy?.confirm ? [] : plans.map((_, i) => i),
  };
  const etag = await save(ctx, job);
  if (key.policy?.confirm) return publicJob(job);
  return execute(ctx, job, etag);
}
export async function requestAction(ctx: Context, key: StoredApiKey, input: unknown) {
  try {
    const value = await run({ ctx, key }, params(input));
    await touchLastUsed(ctx.env.BUCKET, key);
    return privateJSON(value);
  } catch (e) {
    const err = problem(e);
    return privateJSON(err, err.status);
  }
}
export async function onRequest(raw: Context) {
  const ctx = storageContext(raw);
  const { request, env } = ctx;
  try {
    check(Number(request.headers.get("content-length") || 0) <= 131072, "Request too large", 413);
    const p = params(await request.json().catch(() => null));
    if (verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD))
      return privateJSON(await review(ctx, p));
    const key = await authorizeApiKey(request, env.BUCKET, "policy-aware", env.WEBDAV_USERNAME);
    if (key instanceof Response) return key;
    return requestAction(ctx, key, p);
  } catch (e) {
    const err = problem(e);
    return privateJSON(err, err.status);
  }
}
