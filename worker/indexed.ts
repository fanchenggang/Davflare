// Optional entry point for a shared bucket. The standard Worker and Pages
// do not register a schedule or subscribe to any queue.
import drive from "./index";
import { isSitesHost } from "../functions/_sites";
import type { Env } from "./http";
import { readyRevision, upsert, type Index } from "../functions/_fileIndex";
import { stableIndexGeneration, STORAGE_KEY } from "../functions/_storage";

type SyncEnv = Pick<Env, "BUCKET" | "FILE_INDEX"> & { FILE_INDEX_SYNC_BUCKET?: string };
type Snapshot = Index & { revision: number };
const actions = new Set([
  "PutObject",
  "CopyObject",
  "CompleteMultipartUpload",
  "DeleteObject",
  "LifecycleDeletion",
]);

async function snapshot(env: SyncEnv): Promise<Snapshot | undefined> {
  const db = env.FILE_INDEX;
  if (!db || !env.FILE_INDEX_SYNC_BUCKET) return;
  const generation = await stableIndexGeneration(env.BUCKET);
  if (!generation) return;
  const state = await db
    .prepare("SELECT revision FROM df_state WHERE id=1 AND generation=? AND phase='ready'")
    .bind(generation)
    .first<{ revision: number }>();
  if (state) return { db, generation, revision: state.revision };
}

// All changes and the scan cursor are guarded by the SAME version. A normal
// drive write, another notification or a rebuild invalidates a stale read.
async function apply(index: Snapshot, objects: R2Object[], removed: string[], next?: string) {
  const { db, generation, revision } = index;
  const statements: D1PreparedStatement[] = [];
  if (removed.length)
    statements.push(
      db
        .prepare(
          `DELETE FROM df_files WHERE key IN (SELECT value FROM json_each(?)) AND ${readyRevision}`,
        )
        .bind(JSON.stringify(removed), generation, revision),
    );
  if (objects.length) statements.push(upsert(index, objects, revision, "ready"));
  if (next !== undefined)
    statements.push(
      db
        .prepare(
          `INSERT INTO df_sync(id,generation,after_key) SELECT 1,?,? WHERE ${readyRevision}
     ON CONFLICT(id) DO UPDATE SET generation=excluded.generation,after_key=excluded.after_key`,
        )
        .bind(generation, next, generation, revision),
    );
  statements.push(
    db
      .prepare(
        "UPDATE df_state SET revision=revision+1 WHERE id=1 AND generation=? AND revision=? AND phase='ready'",
      )
      .bind(generation, revision),
  );
  const result = await db.batch(statements);
  return result.at(-1)!.meta.changes === 1;
}

// R2 notifications may be duplicated, delayed, or delivered out of order.
// Never replay a deletion or trust object metadata from the event payload.
export async function syncEvents(batch: MessageBatch, env: SyncEnv) {
  if (!env.FILE_INDEX || !env.FILE_INDEX_SYNC_BUCKET) return;
  const keys = new Set<string>();
  for (const message of batch.messages) {
    const event = message.body as { bucket?: string; action?: string; object?: { key?: string } } | null;
    const key = event?.object?.key;
    if (
      event?.bucket === env.FILE_INDEX_SYNC_BUCKET &&
      actions.has(event.action ?? "") &&
      typeof key === "string" &&
      key &&
      key !== STORAGE_KEY
    )
      keys.add(key);
  }
  if (!keys.size) return;
  const index = await snapshot(env);
  if (!index) return batch.retryAll({ delaySeconds: 30 });
  const objects: R2Object[] = [],
    removed: string[] = [];
  for (const key of keys) {
    const current = await env.BUCKET.head(key);
    if (current) objects.push(current);
    else removed.push(key);
  }
  if (!(await apply(index, objects, removed))) batch.retryAll({ delaySeconds: 10 });
}

// A bounded merge of R2 and D1 key ranges also finds missed deletes. Both
// systems use UTF-8 byte ordering, which differs from JS string ordering.
function compareKey(a: string, b: string) {
  const encoder = new TextEncoder();
  const left = encoder.encode(a),
    right = encoder.encode(b);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return left.length - right.length;
}

export async function reconcile(env: SyncEnv) {
  const index = await snapshot(env);
  if (!index) return;
  const { db, generation } = index;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS df_sync (
    id INTEGER PRIMARY KEY CHECK(id=1), generation TEXT NOT NULL, after_key TEXT NOT NULL)`,
    )
    .run();
  const start =
    (await db
      .prepare("SELECT after_key FROM df_sync WHERE id=1 AND generation=?")
      .bind(generation)
      .first<string>("after_key")) ?? "";
  const limit = 150;
  const [page, stored] = await Promise.all([
    env.BUCKET.list({
      startAfter: start || undefined,
      limit,
      include: ["httpMetadata", "customMetadata"],
    }),
    db
      .prepare("SELECT key FROM df_files WHERE key>? ORDER BY key LIMIT ?")
      .bind(start, limit + 1)
      .all<{ key: string }>(),
  ]);
  if (page.truncated && !page.objects.length) return;
  const ends = [];
  if (page.truncated) ends.push(page.objects.at(-1)!.key);
  if (stored.results.length > limit) ends.push(stored.results[limit - 1].key);
  const next = ends.sort(compareKey)[0] ?? "";
  const within = (key: string) => !next || compareKey(key, next) <= 0;
  const objects = page.objects.filter((o) => o.key !== STORAGE_KEY && within(o.key));
  const seen = new Set(objects.map((o) => o.key));
  const removed = stored.results.map((row) => row.key).filter((key) => within(key) && !seen.has(key));
  return apply(index, objects, removed, next);
}

export default {
  fetch(request: Request, env) {
    const host = new URL(request.url).hostname;
    // A typo in the publication host must not expose the drive on that origin.
    if (
      env.FILE_INDEX_HOST &&
      !isSitesHost(host, env.FILE_INDEX_HOST) &&
      !isSitesHost(host, env.SITES_HOST)
    )
      return new Response(null, { status: 404 });
    return drive.fetch(request, env);
  },
  queue: syncEvents,
  async scheduled(event, env) {
    if (env.FILE_INDEX_SYNC_CRON && event.cron === env.FILE_INDEX_SYNC_CRON) await reconcile(env);
    else await drive.scheduled(event, env);
  },
} satisfies ExportedHandler<Env & SyncEnv & { ASSETS: Fetcher; FILE_INDEX_SYNC_CRON?: string }>;
