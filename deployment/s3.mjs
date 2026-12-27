// R2 operations used by the Pages handlers, backed by a dedicated S3 bucket.
// Require atomic conditional writes. Never silently retry a failed CAS as a plain PUT.
import * as S3 from "@aws-sdk/client-s3";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import pLimit from "p-limit";

const fields = {
  ContentType: "content-type",
  ContentDisposition: "content-disposition",
  ContentEncoding: "content-encoding",
  CacheControl: "cache-control",
  ContentLanguage: "content-language",
};
const lower = (s) => s[0].toLowerCase() + s.slice(1);
function metadata({ httpMetadata, customMetadata }) {
  const out = { Metadata: { "davflare-version": crypto.randomUUID() } };
  for (const [field, header] of Object.entries(fields)) {
    const value =
      httpMetadata instanceof Headers ? httpMetadata.get(header) : httpMetadata?.[lower(field)];
    if (value) out[field] = value;
  }
  if (customMetadata)
    out.Metadata.davflare = Buffer.from(JSON.stringify(customMetadata)).toString("base64");
  return out;
}
function object(key, row) {
  const httpMetadata = {};
  for (const field of Object.keys(fields)) if (row[field]) httpMetadata[lower(field)] = row[field];
  const contentRange = row.ContentRange?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
  const result = {
    key,
    version: row.VersionId && row.VersionId !== "null" ? row.VersionId : row.Metadata?.["davflare-version"],
    uploaded: row.LastModified || new Date(),
    size: contentRange ? +contentRange[3] : (row.Size ?? row.ContentLength),
    etag: row.ETag.replaceAll('"', ""),
    httpEtag: row.ETag,
    httpMetadata,
    customMetadata: row.Metadata?.davflare
      ? JSON.parse(Buffer.from(row.Metadata.davflare, "base64").toString())
      : {},
    writeHttpMetadata(headers) {
      for (const [field, name] of Object.entries(fields)) if (row[field]) headers.set(name, row[field]);
    },
  };
  if (contentRange) result.range = { offset: +contentRange[1], length: row.ContentLength };
  if (row.Body) {
    const body = Readable.toWeb(row.Body);
    Object.assign(result, {
      body,
      text: () => new Response(body).text(),
      arrayBuffer: () => new Response(body).arrayBuffer(),
      json: () => new Response(body).json(),
      blob: () => new Response(body).blob(),
    });
  }
  return result;
}
const quoted = (s) => (!s || s === "*" || s.startsWith('"') ? s : '"' + s + '"');
function conditions(c) {
  if (c instanceof Headers)
    return {
      IfMatch: c.get("if-match") || undefined,
      IfNoneMatch: c.get("if-none-match") || undefined,
      IfModifiedSince: c.has("if-modified-since") ? new Date(c.get("if-modified-since")) : undefined,
      IfUnmodifiedSince: c.has("if-unmodified-since")
        ? new Date(c.get("if-unmodified-since"))
        : undefined,
    };
  return { IfMatch: quoted(c?.etagMatches), IfNoneMatch: quoted(c?.etagDoesNotMatch) };
}
async function withBody(input, send) {
  if (input instanceof Blob) input = input.stream();
  if (!(input instanceof ReadableStream)) {
    const Body = Buffer.from(input ?? "");
    return send({ Body, ContentLength: Body.length });
  }
  // Streaming requests may not have a known length. Spool to a private temp
  // directory so SDK retries, multipart and large copies don't exhaust RAM.
  const dir = await mkdtemp(tmpdir() + "/davflare-");
  try {
    const file = dir + "/body";
    await pipeline(Readable.fromWeb(input), createWriteStream(file, { mode: 0o600 }));
    return await send({ Body: createReadStream(file), ContentLength: (await stat(file)).size });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const status = (e) => e.$metadata?.httpStatusCode;
export function s3Bucket(config) {
  if (config.S3_ENDPOINT) {
    const endpoint = new URL(config.S3_ENDPOINT);
    if (
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash ||
      !["https:", "http:"].includes(endpoint.protocol)
    )
      throw Error("Invalid S3 endpoint");
  }
  const client = new S3.S3Client({
    region: config.AWS_REGION || "us-east-1",
    endpoint: config.S3_ENDPOINT || undefined,
    forcePathStyle: config.S3_PATH_STYLE !== "false",
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  const send = (Command, params) => client.send(new Command({ Bucket: config.S3_BUCKET, ...params }));
  async function head(Key) {
    try {
      return object(Key, await send(S3.HeadObjectCommand, { Key }));
    } catch (e) {
      if (status(e) === 404) return null;
      throw e;
    }
  }
  async function get(Key, { onlyIf, range } = {}) {
    const Range =
      range instanceof Headers
        ? range.get("range") || undefined
        : range?.suffix
          ? "bytes=-" + range.suffix
          : range
            ? "bytes=" +
              (range.offset || 0) +
              "-" +
              (range.length ? (range.offset || 0) + range.length - 1 : "")
            : undefined;
    try {
      return object(Key, await send(S3.GetObjectCommand, { Key, Range, ...conditions(onlyIf) }));
    } catch (e) {
      if (status(e) === 404) return null;
      if ([304, 412].includes(status(e))) return head(Key);
      throw e;
    }
  }
  async function put(Key, body, options = {}) {
    const cond = conditions(options.onlyIf);
    if (
      options.onlyIf?.uploadedBefore ||
      cond.IfUnmodifiedSince ||
      cond.IfModifiedSince ||
      cond.IfMatch === "*" ||
      (cond.IfNoneMatch && cond.IfNoneMatch !== "*")
    ) {
      const old = await head(Key);
      const before = options.onlyIf?.uploadedBefore || cond.IfUnmodifiedSince;
      if (
        !old ||
        (before && old.uploaded > before) ||
        (cond.IfModifiedSince && old.uploaded <= cond.IfModifiedSince) ||
        (cond.IfMatch && cond.IfMatch !== "*" && cond.IfMatch !== old.httpEtag) ||
        cond.IfNoneMatch === old.httpEtag ||
        cond.IfNoneMatch === "*"
      )
        return null;
      cond.IfMatch = old.httpEtag;
      delete cond.IfNoneMatch;
    }
    const meta = metadata(options);
    try {
      return await withBody(body, async (payload) => {
        const row = await send(S3.PutObjectCommand, { Key, ...cond, ...meta, ...payload });
        return object(Key, { ...meta, ContentLength: payload.ContentLength, ETag: row.ETag });
      });
    } catch (e) {
      if (status(e) === 412) return null;
      throw e;
    }
  }
  const limit = pLimit(8);
  async function list({ prefix, delimiter, cursor, limit: max, include, startAfter } = {}) {
    const page = await send(S3.ListObjectsV2Command, {
      Prefix: prefix,
      Delimiter: delimiter,
      ContinuationToken: cursor,
      StartAfter: startAfter,
      MaxKeys: max,
    });
    const objects = await Promise.all(
      (page.Contents || []).map((r) => (include?.length ? limit(() => head(r.Key)) : object(r.Key, r))),
    );
    return {
      objects: objects.filter(Boolean),
      delimitedPrefixes: (page.CommonPrefixes || []).map((p) => p.Prefix),
      truncated: !!page.IsTruncated,
      cursor: page.NextContinuationToken,
    };
  }
  async function remove(keys) {
    for (const Key of Array.isArray(keys) ? keys : [keys]) await send(S3.DeleteObjectCommand, { Key });
  }
  function resumeMultipartUpload(Key, UploadId) {
    const input = { Key, UploadId };
    return {
      key: Key,
      uploadId: UploadId,
      uploadPart: (partNumber, data) =>
        withBody(data, async (body) => {
          const r = await send(S3.UploadPartCommand, { ...input, PartNumber: partNumber, ...body });
          return { partNumber, etag: r.ETag.replaceAll('"', "") };
        }),
      async complete(parts) {
        await send(S3.CompleteMultipartUploadCommand, {
          ...input,
          MultipartUpload: {
            Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: quoted(p.etag) })),
          },
        });
        return head(Key);
      },
      abort: () => send(S3.AbortMultipartUploadCommand, input),
    };
  }
  // Some compatible providers silently ignore conditional PUT headers. Test
  // only a disposable private object and cache a successful check per bucket.
  let conditionalCheck;
  async function checkConditions() {
    const key = "_$flaredrive$/collections/probe-" + crypto.randomUUID();
    const create = { onlyIf: { etagDoesNotMatch: "*" } };
    if (!await put(key,"first",create)) return false;
    try {
      if (await put(key,"again",create)) return false;
      const stale = { onlyIf: { etagMatches: "00000000000000000000000000000000" } };
      return (await put(key,"stale",stale)) === null;
    } finally {
      await remove(key);
    }
  }
  return {
    async checkCollectionWrites() {
      conditionalCheck ??= checkConditions().catch(() => false);
      const ok = await conditionalCheck;
      if (!ok) conditionalCheck = undefined;
      return ok;
    },
    head,
    get,
    put,
    list,
    delete: remove,
    resumeMultipartUpload,
    async createMultipartUpload(Key, options = {}) {
      const r = await send(S3.CreateMultipartUploadCommand, { Key, ...metadata(options) });
      return resumeMultipartUpload(Key, r.UploadId);
    },
  };
}
