import type { Activity } from "../shared/workspace";
import type { RequestContext } from "../worker/http";
import { isCollectionObject } from "./api/_apikey";
import { advanceIndex, indexChange, matchesPendingRows, type Index, type IndexEnv, type IndexStatus } from "./_fileIndex";
import { snapshot } from "./_history";

export const STORAGE_KEY = "_$flaredrive$/storage.json";

type Pending = { keys: string[]; partNumber?: number; bytes: number; startedAt: string; failed?: boolean; previousBytes?: number };
type Upload = { key: string; parts: Record<string, { size: number; etag: string }> };
type StorageState = {
  version: 1;
  indexGeneration?: string;
  activity?: Activity[];
  ready: boolean;
  limitBytes: number | null;
  usedBytes: number;
  pending: Record<string, Pending>;
  uploads: Record<string, Upload>;
};

export class StorageError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const originals = new WeakMap<R2Bucket, R2Bucket>();
export function storageBucket(bucket: R2Bucket): R2Bucket { return originals.get(bucket) || bucket; }

export function storageContext<Env extends { BUCKET: R2Bucket }>(context: RequestContext<Env>): RequestContext<Env> {
  const shared = (context.data as { storageQuota?: { errors: StorageError[] } }).storageQuota;
  if (!shared) return context;
  const storage = withStorageQuota(
    context.env.BUCKET,
    context.request,
    (error) => shared.errors.push(error),
    (context.env as { HISTORY?: R2Bucket }).HISTORY,
    undefined,
    (context.env as IndexEnv).FILE_INDEX,
    (context.env as {AUDIT_LOG?: string}).AUDIT_LOG === "1"
  );
  return { ...context, env: { ...context.env, BUCKET: storage.bucket } };
}

// A terminated request can leave a durable write reservation. Do not unlock
// anything or release quota. Only a bounded set of old, single-object locks
// with no reserved bytes can be checked against R2 before serving the index.
function pendingIndexKeys(state: StorageState) {
  const entries = Object.values(state.pending);
  if (!state.ready || entries.length > 4) return null;
  const keys: string[] = [];
  for (const entry of entries) {
    const started = Date.parse(entry.startedAt);
    if (entry.failed || entry.bytes !== 0 || entry.partNumber !== undefined ||
        entry.keys.length !== 1 || !entry.keys[0].startsWith("object:") ||
        !Number.isFinite(started) || Date.now() - started < 86_400_000) return null;
    keys.push(entry.keys[0].slice("object:".length));
  }
  return keys;
}

// The generation is only a cache validity token. A failed D1 write clears
// it in the same R2 CAS that releases the reservation, including after unbinding.
export async function fileIndexStatus(env: IndexEnv, reset = false): Promise<(IndexStatus & { generation?: string }) | undefined> {
  if (!env.FILE_INDEX) return;
  const bucket = storageBucket(env.BUCKET);
  try {
    const loaded = await readState(bucket);
    let pending = loaded ? pendingIndexKeys(loaded.state) : [];
    if (!pending) return { phase: "busy", scanned: 0 };
    let generation = loaded?.state.indexGeneration;
    if (!generation || reset) {
      generation = await mutate(bucket, state => {
        pending = pendingIndexKeys(state);
        if (!pending) return undefined;
        if (reset || !state.indexGeneration) state.indexGeneration = crypto.randomUUID();
        return state.indexGeneration;
      });
    }
    if (!generation) return { phase: "busy", scanned: 0 };
    const index = { db: env.FILE_INDEX, generation };
    const status = await advanceIndex(index, bucket, STORAGE_KEY);
    if (status.phase === "ready" && pending.length && !(await matchesPendingRows(index, bucket, pending))) {
      // A late write may have landed without its bookkeeping. Never serve
      // the stale generation, and let the next request rebuild it from R2.
      await mutate(bucket, state => {
        if (state.indexGeneration === generation) delete state.indexGeneration;
      });
      return { phase: "busy", scanned: 0 };
    }
    return { ...status, generation };
  } catch {
    return { phase: "unavailable", scanned: 0 };
  }
}

export async function indexed<T>(env: IndexEnv, query: (index: Index) => Promise<T>) {
  if (!env.FILE_INDEX) return;
  const status = await fileIndexStatus(env);
  if (status?.phase !== "ready" || !status.generation) return;
  try {
    return await query({ db: env.FILE_INDEX, generation: status.generation });
  } catch {
    return undefined;
  }
}

async function scanBytes(bucket: R2Bucket): Promise<number> {
  let bytes = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ cursor });
    for (const object of page.objects) if (object.key !== STORAGE_KEY) bytes += object.size;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return bytes;
}

async function readState(bucket: R2Bucket) {
  const object = await bucket.get(STORAGE_KEY);
  if (!object) return null;
  const state = await object.json<StorageState>();
  if (state.version !== 1) throw new StorageError(503, "Unsupported storage accounting version");
  return { state, etag: object.etag };
}

// Maintenance never initializes, recounts or writes the quota ledger.
export async function stableIndexGeneration(bucket: R2Bucket) {
  const state = (await readState(storageBucket(bucket)))?.state;
  return state && pendingIndexKeys(state) ? state.indexGeneration : undefined;
}

export async function recentActivity(bucket: R2Bucket) {
  return (await readState(storageBucket(bucket)))?.state.activity ?? [];
}

async function initialize(bucket: R2Bucket): Promise<void> {
  const state: StorageState = { version: 1, ready: false, limitBytes: null, usedBytes: 0, pending: {}, uploads: {} };
  const claimed = await bucket.put(STORAGE_KEY, JSON.stringify(state), { onlyIf: { etagDoesNotMatch: "*" } });
  if (!claimed) return;
  try {
    state.usedBytes = await scanBytes(bucket);
    state.ready = true;
    await bucket.put(STORAGE_KEY, JSON.stringify(state), { onlyIf: { etagMatches: claimed.etag } });
  } catch (error) {
    const current = await bucket.head(STORAGE_KEY);
    if (current?.etag === claimed.etag) await bucket.delete(STORAGE_KEY);
    throw error;
  }
}

async function mutate<T>(bucket: R2Bucket, update: (state: StorageState) => T): Promise<T> {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const loaded = await readState(bucket);
      if (!loaded) { await initialize(bucket); continue; }
      if (!loaded.state.ready) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        continue;
      }
      const result = update(loaded.state);
      const saved = await bucket.put(STORAGE_KEY, JSON.stringify(loaded.state), { onlyIf: { etagMatches: loaded.etag } });
      if (saved) return result;
    } catch (error) {
      if (!/429|rate.?limit|too many requests/i.test(String(error))) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(1000, 50 * 2 ** attempt) + Math.random() * 100));
  }
  throw new StorageError(503, "Storage accounting is busy; retry later");
}

function multipartBytes(state: StorageState): number {
  return Object.values(state.uploads).reduce((total, upload) => total + Object.values(upload.parts).reduce((sum, part) => sum + part.size, 0), 0);
}

function occupiedBytes(state: StorageState): number {
  return state.usedBytes + multipartBytes(state) + Object.values(state.pending).reduce((sum, item) => sum + item.bytes, 0);
}

function checkLimit(state: StorageState, extra: number) {
  if (extra > 0 && state.limitBytes !== null && occupiedBytes(state) + extra > state.limitBytes) {
    throw new StorageError(507, "Storage limit exceeded. Free space or increase the limit in Settings.");
  }
}

export async function storageStatus(input: R2Bucket) {
  const bucket = storageBucket(input);
  if (!(await readState(bucket))) await initialize(bucket);
  const loaded = await readState(bucket);
  if (!loaded || !loaded.state.ready) throw new StorageError(503, "Storage recount in progress; retry later");
  const state = loaded.state;
  const reservedBytes = occupiedBytes(state) - state.usedBytes;
  return { usedBytes: state.usedBytes, reservedBytes, limitBytes: state.limitBytes, pendingOperations: Object.keys(state.pending).length, failedOperations: Object.values(state.pending).filter((entry) => entry.failed).length, incompleteUploads: Object.keys(state.uploads).length };
}

export async function setStorageLimit(input: R2Bucket, limitBytes: number | null) {
  if (limitBytes !== null && (!Number.isSafeInteger(limitBytes) || limitBytes <= 0)) throw new StorageError(400, "limitBytes must be a positive integer or null");
  const bucket = storageBucket(input);
  await mutate(bucket, (state) => { state.limitBytes = limitBytes; });
  return storageStatus(bucket);
}

export async function recountStorage(input: R2Bucket, recover = false) {
  const bucket = storageBucket(input);
  await mutate(bucket, (state) => {
    if (Object.values(state.pending).some((entry) => !recover || !entry.failed)) throw new StorageError(409, "Storage writes are still pending; stop clients before recovery");
    delete state.indexGeneration;
    state.ready = false;
  });
  const loaded = (await readState(bucket))!;
  if (recover) {
    try {
      for (const [uploadId, upload] of Object.entries(loaded.state.uploads)) {
        try { await bucket.resumeMultipartUpload(upload.key, uploadId).abort(); }
        catch (error) { if (!/not found|does not exist|already (?:closed|completed|aborted)/i.test(String(error))) throw error; }
      }
      loaded.state.uploads = {};
      loaded.state.pending = {};
    } catch (error) {
      loaded.state.ready = true;
      await bucket.put(STORAGE_KEY, JSON.stringify(loaded.state), { onlyIf: { etagMatches: loaded.etag } });
      throw error;
    }
  }
  try {
    loaded.state.usedBytes = await scanBytes(bucket);
    loaded.state.ready = true;
    const saved = await bucket.put(STORAGE_KEY, JSON.stringify(loaded.state), { onlyIf: { etagMatches: loaded.etag } });
    if (!saved) throw new StorageError(503, "Storage recount conflicted; retry later");
  } catch (error) {
    loaded.state.ready = true;
    await bucket.put(STORAGE_KEY, JSON.stringify(loaded.state), { onlyIf: { etagMatches: loaded.etag } });
    throw error;
  }
  return storageStatus(bucket);
}

/** Reconcile one failed single-object PUT. Its reservation excludes concurrent
 * writes until the accounting CAS succeeds. Never clear a live or multipart entry. */
export async function reconcileFailedPut(input: R2Bucket, key: string) {
  const bucket = storageBucket(input);
  const loaded = await readState(bucket);
  if (!loaded) return;
  const failed = Object.entries(loaded.state.pending).find(([, item]) =>
    item.failed && item.previousBytes !== undefined &&
    item.keys.length === 1 && item.keys[0] === "object:" + key);
  if (!failed) return;
  const [id] = failed;
  const actual = await bucket.head(key);
  await mutate(bucket, state => {
    const item = state.pending[id];
    if (!item?.failed || item.previousBytes === undefined) return;
    state.usedBytes += (actual?.size ?? 0) - item.previousBytes;
    delete state.pending[id];
  });
}

export function withStorageQuota(
  input: R2Bucket,
  request: Request,
  onError?: (error: StorageError) => void,
  archive?: R2Bucket,
  source?: R2ObjectBody,
  db?: D1Database,
  audit = false
): { bucket: R2Bucket } {
  const bucket = storageBucket(input);
  const sizes = new WeakMap<ReadableStream, number>();
  if (source) sizes.set(source.body, source.size);
  const contentLength = request.headers.get("Content-Length");
  if (request.body && contentLength !== null && /^\d+$/.test(contentLength)) sizes.set(request.body, Number(contentLength));

  function sizeOf(value: ReadableStream | ArrayBuffer | ArrayBufferView | string | null | Blob): number {
    if (value === null) return 0;
    if (typeof value === "string") return new TextEncoder().encode(value).byteLength;
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value.byteLength;
    if (value instanceof Blob) return value.size;
    const size = sizes.get(value as ReadableStream);
    if (size === undefined || !Number.isSafeInteger(size)) throw new StorageError(411, "Upload requires a known Content-Length");
    return size;
  }

  const generations = db && new Map<string, string>();
  async function begin(keys: string[], partNumber?: number): Promise<string> {
    const id = crypto.randomUUID();
    await mutate(bucket, (state) => {
      // Distinct parts can reserve capacity concurrently. A full upload lock
      // (complete, abort, legacy or uncertain write) still excludes every part.
      const locked = Object.values(state.pending).some((entry) => {
        if (!entry.keys.some((key) => keys.includes(key))) return false;
        return entry.failed || partNumber === undefined ||
          entry.partNumber === undefined || entry.partNumber === partNumber;
      });
      if (locked) throw new StorageError(503, "This file has a pending write; retry later");
      if (Object.keys(state.pending).length >= 100) throw new StorageError(503, "Too many pending storage writes");
      if (state.indexGeneration) generations?.set(id, state.indexGeneration);
      else generations?.delete(id);
      state.pending[id] = { keys, partNumber, bytes: 0, startedAt: new Date().toISOString() };
    });
    return id;
  }

  async function finish(id: string, update: (state: StorageState) => void = () => {}, change?: R2Object | string[]) {
    const generation = generations?.get(id);
    generations?.delete(id);
    const synced = change && generation && db
      ? await indexChange({ db, generation }, change).catch(() => false)
      : false;
    await mutate(bucket, (state) => {
      if (!state.pending[id]) throw new StorageError(503, "Storage reservation is missing");
      if (change && !synced && state.indexGeneration) delete state.indexGeneration;
      // Keep a bounded, path-free history in the existing ledger CAS. No extra
      // R2 writes, and no logging of credentials, URLs or private metadata.
      if (audit && change) {
        const keys = Array.isArray(change) ? change : [change.key];
        const count = keys.filter(key => !key.startsWith("_$flaredrive$/")).length;
        if (count) {
          const event: Activity = {
            at: new Date().toISOString(),
            method: request.method.slice(0, 16),
            action: Array.isArray(change) ? "delete" : "put",
            count,
          };
          state.activity = [event, ...(state.activity ?? [])].slice(0, 100);
        }
      }
      update(state);
      delete state.pending[id];
    });
  }

  async function reserve(id: string, bytes: number) {
    if (bytes === 0) return;
    await mutate(bucket, (state) => {
      checkLimit(state, bytes);
      state.pending[id].bytes = bytes;
    });
  }

  async function guarded<T>(action: () => Promise<T>): Promise<T> {
    try { return await action(); }
    catch (error) {
      if (error instanceof StorageError) onError?.(error);
      throw error;
    }
  }

  async function write<T>(id: string, action: () => Promise<T>, previousBytes?: number): Promise<T> {
    try { return await action(); }
    catch (error) {
      await mutate(bucket, (state) => { const pending = state.pending[id];
        if (pending) {
          delete state.indexGeneration;
          pending.failed = true;
          pending.previousBytes = previousBytes;
        } });
      throw error;
    }
  }

  function multipart(upload: R2MultipartUpload): R2MultipartUpload {
    const resource = `upload:${upload.uploadId}`;
    return {
      key: upload.key,
      uploadId: upload.uploadId,
      uploadPart: (partNumber, value, options) => guarded(async () => {
        const size = sizeOf(value);
        const id = await begin([resource], partNumber);
        try {
          await mutate(bucket, (state) => {
            const entry = state.uploads[upload.uploadId];
            if (!entry || entry.key !== upload.key) throw new StorageError(409, "Restart this upload to enable storage accounting");
            const extra = Math.max(0, size - (entry.parts[String(partNumber)]?.size || 0));
            checkLimit(state, extra);
            state.pending[id].bytes = extra;
          });
        } catch (error) { await finish(id); throw error; }
        return write(id, async () => {
          const part = await upload.uploadPart(partNumber, value, options);
          await finish(id, (state) => { state.uploads[upload.uploadId].parts[String(partNumber)] = { size, etag: part.etag }; });
          return part;
        });
      }),
      complete: (parts) => guarded(async () => {
        const id = await begin([resource, `object:${upload.key}`]);
        let previous: R2Object | null;
        try {
          const loaded = (await readState(bucket))!;
          const entry = loaded.state.uploads[upload.uploadId];
          if (!entry || entry.key !== upload.key || parts.some((part) => entry.parts[String(part.partNumber)]?.etag !== part.etag)) throw new StorageError(409, "Upload parts are not accounted for; restart the upload");
          previous = await bucket.head(upload.key);
          await snapshot(bucket, archive, previous);
        } catch (error) { await finish(id); throw error; }
        return write(id, async () => {
          const object = await upload.complete(parts);
          await finish(id, (state) => {
            state.usedBytes += object.size - (previous?.size || 0);
            delete state.uploads[upload.uploadId];
          }, object);
          return object;
        });
      }),
      abort: () => guarded(async () => {
        const id = await begin([resource]);
        await write(id, async () => {
          await upload.abort();
          await finish(id, (state) => { delete state.uploads[upload.uploadId]; });
        });
      }),
    };
  }

  const wrapped = new Proxy(bucket, {
    get(target, property) {
      if (property === "put") return (key: string, value: Parameters<R2Bucket["put"]>[1], options?: R2PutOptions) => guarded(async () => {
        if (key === STORAGE_KEY) throw new StorageError(403, "Storage accounting is protected");
        const size = sizeOf(value);
        const id = await begin([`object:${key}`]);
        let previous: R2Object | null;
        try {
          previous = await bucket.head(key);
          if (source && isCollectionObject(previous)) {
            throw new StorageError(409, "Cannot restore over a folder");
          }
          await reserve(id, Math.max(0, size - (previous?.size || 0)));
          await snapshot(bucket, archive, previous);
        } catch (error) { await finish(id); throw error; }
        return write(id, async () => {
          const object = await bucket.put(key, value, options);
          await finish(id, (state) => { if (object) state.usedBytes += object.size - (previous?.size || 0); }, object ?? undefined);
          return object;
        }, previous?.size ?? 0);
      });
      if (property === "delete") return (keys: string | string[]) => guarded(async () => {
        const selected = [...new Set(Array.isArray(keys) ? keys : [keys])];
        if (selected.includes(STORAGE_KEY)) throw new StorageError(403, "Storage accounting is protected");
        const id = await begin(selected.map((key) => `object:${key}`));
        await write(id, async () => {
          const objects = await Promise.all(selected.map((key) => bucket.head(key)));
          await bucket.delete(selected);
          await finish(id, (state) => { state.usedBytes -= objects.reduce((sum, object) => sum + (object?.size || 0), 0); }, selected);
        });
      });
      if (property === "get") return async (key: string, options?: R2GetOptions) => {
        const object = await bucket.get(key, options);
        if (object && "body" in object && object.body) {
          const range = object.range;
          const size = !range ? object.size : "suffix" in range ? Math.min(range.suffix, object.size) : Math.min(range.length ?? object.size, object.size - (range.offset || 0));
          sizes.set(object.body, size);
        }
        return object;
      };
      if (property === "createMultipartUpload") return (key: string, options?: R2MultipartOptions) => guarded(async () => {
        if (key === STORAGE_KEY) throw new StorageError(403, "Storage accounting is protected");
        const upload = await bucket.createMultipartUpload(key, options);
        try {
          await mutate(bucket, (state) => {
            if (Object.keys(state.uploads).length >= 100) throw new StorageError(503, "Too many incomplete uploads; cancel unused uploads first");
            state.uploads[upload.uploadId] = { key, parts: {} };
          });
        } catch (error) { await upload.abort(); throw error; }
        return multipart(upload);
      });
      if (property === "resumeMultipartUpload") return (key: string, uploadId: string) => {
        if (key === STORAGE_KEY) throw new StorageError(403, "Storage accounting is protected");
        return multipart(bucket.resumeMultipartUpload(key, uploadId));
      };
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  originals.set(wrapped, bucket);
  return { bucket: wrapped };
}
