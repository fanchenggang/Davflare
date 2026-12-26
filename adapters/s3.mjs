import { AwsClient } from "aws4fetch";
import { DOMParser } from "@xmldom/xmldom";
import { dir, missing } from "./sdk.mjs";
export function s3(env) {
  const base = new URL(env.S3_BUCKET_URL);
  if (base.protocol !== "https:" || base.search || base.hash || base.username || base.password)
    throw Error("bucket");
  const client = new AwsClient({
    accessKeyId: env.S3_KEY,
    secretAccessKey: env.S3_SECRET,
    service: "s3",
    region: env.S3_REGION || "auto",
  });
  const call = (suffix, init = {}) =>
    client.fetch(base.href.replace(/\/$/, "") + "/" + suffix, { ...init, redirect: "manual" });
  async function list(parts, cursor) {
    const prefix = parts.length ? parts.join("/") + "/" : "";
    const params = new URLSearchParams({ "list-type": "2", "max-keys": "200", delimiter: "/", prefix });
    if (cursor) params.set("continuation-token", cursor);
    const r = await call("?" + params);
    if (!r.ok) throw r;
    const xml = await r.text();
    if (xml.length > 4194304 || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error("xml");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const value = (el, key) => el.getElementsByTagName(key)[0]?.textContent;
    const children = (tag) => Array.from(doc.getElementsByTagName(tag));
    const items = children("CommonPrefixes").map((e) =>
      dir(value(e, "Prefix").slice(prefix.length, -1)),
    );
    for (const e of children("Contents")) {
      const name = value(e, "Key").slice(prefix.length);
      if (name) items.push({ name, isDir: false, size: Number(value(e, "Size")) });
    }
    return { items, nextCursor: value(doc, "NextContinuationToken") };
  }
  const key = (parts) => parts.map(encodeURIComponent).join("/");
  return {
    list,
    async stat(parts) {
      const r = await call(key(parts), { method: "HEAD" });
      const name = parts.at(-1);
      if (r.ok)
        return {
          name,
          isDir: false,
          size: Number(r.headers.get("content-length")),
          contentType: r.headers.get("content-type"),
        };
      if (r.status !== 404) throw r;
      return (await list(parts)).items.length ? dir(name) : missing();
    },
    read: (parts, headers) => call(key(parts), { headers }),
  };
}
