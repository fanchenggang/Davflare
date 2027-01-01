import { isCollectionObject, isInternalKey } from "./api/_apikey";

// Only derived metadata lives here. A dedicated database belongs to one drive.
// Every batch checks the generation held by the R2 storage ledger.
type State = {
  generation: string;
  phase: "clearing" | "building" | "ready";
  cursor: string;
  scanned: number;
  revision: number;
};
export type IndexStatus = { phase: State["phase"] | "unavailable" | "busy"; scanned: number };
export type IndexEnv = {
  BUCKET: R2Bucket;
  FILE_INDEX?: D1Database;
  FILE_INDEX_HOST?: string;
};

// One Pages project may serve several aliases for the same bucket. Restrict
// queries and rebuild controls, but keep shared writes coherent on every alias.
export function canQueryIndex(env: IndexEnv, request: Request) {
  if (!env.FILE_INDEX) return false;
  const host = env.FILE_INDEX_HOST?.trim().toLowerCase();
  return !host || new URL(request.url).hostname === host;
}
export type Index = { db: D1Database; generation: string };

const schema = [
  `CREATE TABLE IF NOT EXISTS df_state (
    id INTEGER PRIMARY KEY CHECK(id=1), generation TEXT NOT NULL, phase TEXT NOT NULL,
    cursor TEXT NOT NULL, scanned INTEGER NOT NULL, revision INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS df_files (
    id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, folded TEXT NOT NULL, basename TEXT NOT NULL,
    size INTEGER NOT NULL, uploaded TEXT, contentType TEXT, thumbnail TEXT,
    etag TEXT, isDir INTEGER, internal TEXT NOT NULL)`,
  "CREATE INDEX IF NOT EXISTS df_names ON df_files(basename,key)",
  "CREATE INDEX IF NOT EXISTS df_groups ON df_files(internal,key,size)",
  // Trigrams preserve substring matching across path components and punctuation.
  "CREATE VIRTUAL TABLE IF NOT EXISTS df_paths USING fts5(folded, tokenize='trigram case_sensitive 1')",
  `CREATE TRIGGER IF NOT EXISTS df_insert AFTER INSERT ON df_files WHEN new.internal=''
    BEGIN INSERT INTO df_paths(rowid,folded) VALUES(new.rowid,new.folded); END`,
  `CREATE TRIGGER IF NOT EXISTS df_delete AFTER DELETE ON df_files WHEN old.internal=''
    BEGIN DELETE FROM df_paths WHERE rowid=old.rowid; END`,
];
const stateSQL = "SELECT generation,phase,cursor,scanned,revision FROM df_state WHERE id=1";
const match = "EXISTS (SELECT 1 FROM df_state WHERE id=1 AND generation=?)";
const matchRevision =
  "EXISTS (SELECT 1 FROM df_state WHERE id=1 AND generation=? AND revision=? AND phase='building')";

async function state(db: D1Database) {
  try {
    return await db.prepare(stateSQL).first<State>();
  } catch (error) {
    if (!String(error).includes("no such table: df_state")) throw error;
    await db.batch(schema.map((sql) => db.prepare(sql)));
    return db.prepare(stateSQL).first<State>();
  }
}

export function internalGroup(key: string) {
  if (!isInternalKey(key)) return "";
  if (key.startsWith("_$flaredrive$/trash/")) return "trash";
  if (key.startsWith("_$flaredrive$/img/")) return "images";
  return "internal";
}

function record(o: R2Object) {
  const internal = internalGroup(o.key);
  if (internal) return [o.key, "", "", o.size, null, null, null, null, null, internal];
  const folded = o.key.toLowerCase();
  return [
    o.key,
    folded,
    folded.slice(folded.lastIndexOf("/") + 1),
    o.size,
    o.uploaded.toISOString(),
    o.httpMetadata?.contentType || "",
    o.customMetadata?.thumbnail || "",
    o.etag,
    Number(isCollectionObject(o)),
    "",
  ];
}

export const readyRevision =
  "EXISTS (SELECT 1 FROM df_state WHERE id=1 AND generation=? AND revision=? AND phase='ready')";

// A single JSON parameter avoids the 100-parameter limit on multi-row inserts.
export function upsert(
  { db, generation }: Index,
  objects: R2Object[],
  revision?: number,
  phase: "building" | "ready" = "building",
) {
  const guard = revision === undefined ? match : phase === "ready" ? readyRevision : matchRevision;
  return db
    .prepare(
      `INSERT INTO df_files(key,folded,basename,size,uploaded,contentType,thumbnail,etag,isDir,internal)
    SELECT ${Array.from({ length: 10 }, (_, i) => "json_extract(value,'$[" + i + "]')").join(",")}
    FROM json_each(?) WHERE ${guard}
    ON CONFLICT(key) DO UPDATE SET size=excluded.size, uploaded=excluded.uploaded,
    contentType=excluded.contentType, thumbnail=excluded.thumbnail, etag=excluded.etag, isDir=excluded.isDir
    WHERE df_files.size IS NOT excluded.size OR df_files.uploaded IS NOT excluded.uploaded
       OR df_files.contentType IS NOT excluded.contentType OR df_files.thumbnail IS NOT excluded.thumbnail
       OR df_files.etag IS NOT excluded.etag OR df_files.isDir IS NOT excluded.isDir`,
    )
    .bind(
      JSON.stringify(objects.map(record)),
      generation,
      ...(revision === undefined ? [] : [revision]),
    );
}

// Called inside the existing per-object reservation, before releasing the R2 lock.
// A changed revision invalidates any concurrent scanner's stale listing.
export async function indexChange(index: Index, change: R2Object | string[]) {
  const { db, generation } = index;
  const result = await db.batch([
    Array.isArray(change)
      ? db
          .prepare(`DELETE FROM df_files WHERE key IN (SELECT value FROM json_each(?)) AND ${match}`)
          .bind(JSON.stringify(change), generation)
      : upsert(index, [change]),
    db.prepare("UPDATE df_state SET revision=revision+1 WHERE id=1 AND generation=?").bind(generation),
  ]);
  return result[1].meta.changes === 1;
}

export async function advanceIndex(
  index: Index,
  bucket: R2Bucket,
  storageKey: string,
): Promise<IndexStatus> {
  const { db, generation } = index;
  let current = await state(db);
  if (current?.generation !== generation) {
    // Never publish the previous generation, even during a resumable cleanup.
    current = await db
      .prepare(
        `INSERT INTO df_state VALUES(1,?,'clearing','',0,0)
      ON CONFLICT(id) DO UPDATE SET generation=excluded.generation,phase='clearing',cursor='',scanned=0,revision=0
      WHERE generation=? RETURNING *`,
      )
      .bind(generation, current?.generation ?? "")
      .first<State>();
    if (!current) return { phase: "busy", scanned: 0 };
  }
  if (current.phase === "clearing") {
    const result = await db.batch([
      db
        .prepare(
          `DELETE FROM df_files WHERE rowid IN (SELECT rowid FROM df_files LIMIT 250) AND EXISTS
        (SELECT 1 FROM df_state WHERE generation=? AND phase='clearing')`,
        )
        .bind(generation),
      db
        .prepare(
          "UPDATE df_state SET phase='building' WHERE generation=? AND phase='clearing' AND NOT EXISTS (SELECT 1 FROM df_files)",
        )
        .bind(generation),
    ]);
    if (!result[1].meta.changes) return { phase: "clearing", scanned: 0 };
    current = await db.prepare(stateSQL).first<State>();
    if (!current || current.generation !== generation) return { phase: "busy", scanned: 0 };
  }
  if (current.phase === "building") {
    const page = await bucket.list({
      limit: 200,
      cursor: current.cursor || undefined,
      include: ["httpMetadata", "customMetadata"],
    });
    const rows = page.objects.filter((object) => object.key !== storageKey);
    const result = await db.batch([
      upsert(index, rows, current.revision),
      db
        .prepare(
          `UPDATE df_state SET cursor=?,phase=?,scanned=scanned+?,revision=revision+1
        WHERE generation=? AND revision=? AND phase='building'`,
        )
        .bind(
          page.truncated ? page.cursor : "",
          page.truncated ? "building" : "ready",
          rows.length,
          generation,
          current.revision,
        ),
    ]);
    if (result[1].meta.changes)
      return { phase: page.truncated ? "building" : "ready", scanned: current.scanned + rows.length };
  }
  return { phase: current.phase, scanned: current.scanned };
}

const cursorPrefix = "df1:";
export function afterKey(cursor?: string) {
  return cursor?.startsWith(cursorPrefix) ? cursor.slice(cursorPrefix.length) : undefined;
}

// Check readiness in the SAME snapshot as the results. A rebuild on another
// Worker may have started between the R2 check and this batch.
async function read(index: Index, statements: D1PreparedStatement[]) {
  const results = await index.db.batch<Record<string, unknown>>([
    ...statements,
    index.db.prepare(stateSQL),
  ]);
  const snapshot = results.pop()!.results[0] as State | undefined;
  if (snapshot?.generation !== index.generation || snapshot.phase !== "ready")
    throw new Error("Index changed");
  return results.map((result) => result.results);
}

// Compare all indexed fields, including metadata-only changes that retain
// an ETag. Missing on both sides is the expected result of a finished delete.
export async function matchesPendingRows(index: Index, bucket: R2Bucket, keys: string[]) {
  const objects = await Promise.all(keys.map((key) => bucket.head(key)));
  const [rows] = await read(index, [
    index.db.prepare(
      "SELECT * FROM df_files WHERE key IN (SELECT value FROM json_each(?))",
    ).bind(JSON.stringify(keys)),
  ]);
  const fields = ["key", "folded", "basename", "size", "uploaded", "contentType", "thumbnail", "etag", "isDir", "internal"];
  return objects.every((object, i) => {
    const row = rows.find((item) => item.key === keys[i]);
    if (!object) return !row;
    return !!row && record(object).every((value, j) => value === row[fields[j]]);
  });
}

export async function searchIndex(
  index: Index,
  lower: string,
  exact: boolean,
  prefix: string,
  after: string,
  limit: number,
) {
  const trigram = !exact && [...lower].length >= 3 && !lower.includes("\0");
  // Drive the join from FTS. Otherwise SQLite can walk the entire key
  // index in ORDER BY order even for a single rare match.
  const from = trigram ? "df_paths CROSS JOIN df_files ON df_files.rowid=df_paths.rowid" : "df_files";
  const condition = exact ? "basename=?" : trigram ? "df_paths MATCH ?" : "instr(folded,?)>0";
  const text = trigram ? '"' + lower.replaceAll('"', '""') + '"' : lower;
  const [items] = await read(index, [
    index.db
      .prepare(
        `SELECT key,size,uploaded,contentType,thumbnail FROM ${from}
    WHERE internal='' AND key>? AND instr(key,?)=1 AND ${condition} ORDER BY key LIMIT ?`,
      )
      .bind(after, prefix, text, limit + 1),
  ]);
  const hasMore = items.length > limit;
  if (hasMore) items.pop();
  return {
    items,
    hasMore,
    nextCursor: hasMore ? cursorPrefix + items[items.length - 1].key : undefined,
  };
}

export async function countIndex(index: Index, paths: string[]) {
  const sql = `WITH children AS (
    SELECT substr(key,length(?)+1) AS child FROM df_files WHERE internal='' AND key>=? AND key<?)
    SELECT count(DISTINCT CASE WHEN instr(child,'/')=0 THEN child ELSE substr(child,1,instr(child,'/')) END) AS n FROM children`;
  const rows = await read(
    index,
    paths.map((path) => index.db.prepare(sql).bind(path + "/", path + "/", path + "0")),
  );
  return Object.fromEntries(paths.map((path, i) => [path, rows[i][0].n]));
}

export async function catalogIndex(index: Index, after: string) {
  const { db } = index;
  const [files, groups] = await read(index, [
    db
      .prepare(
        `SELECT key,size,uploaded,contentType,etag,isDir FROM df_files
      WHERE internal='' AND key>? ORDER BY key LIMIT 500`,
      )
      .bind(after),
    // Aggregate hidden objects in the same key interval as this page, so a
    // cursor can switch back to R2 mid-scan without double-counting bytes.
    db
      .prepare(
        `SELECT internal, sum(size) AS bytes FROM df_files
      WHERE internal IN ('trash','images','internal') AND key>? AND key<=coalesce(
        (SELECT key FROM df_files WHERE internal='' AND key>? ORDER BY key LIMIT 1 OFFSET 499),
        (SELECT max(key) FROM df_files)) GROUP BY internal`,
      )
      .bind(after, after),
  ]);
  const more = files.length === 500;
  const totals: Record<string, number> = { trash: 0, images: 0, internal: 0 };
  for (const group of groups) totals[String(group.internal)] = Number(group.bytes);
  return {
    items: files.map((file) => ({
      ...file,
      name: String(file.key).split("/").pop(),
      isDir: !!file.isDir,
    })),
    totals,
    cursor: more ? cursorPrefix + files[files.length - 1].key : null,
  };
}
