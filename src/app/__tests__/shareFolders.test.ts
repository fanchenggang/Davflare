import { onRequestGet, onRequestHead, onRequestPost } from "../../../functions/share/[[token]]";
import { InMemoryBucket, makeContext } from "../testInMemoryBucket";

function fixture() {
  const bucket = new InMemoryBucket();
  bucket.seed([
    { key: "_$flaredrive$/shares/folder.json", body: JSON.stringify({ key: "docs", isDir: true, extractCode: "1234" }) },
    { key: "docs/sub/你好 %.txt", body: "private text", contentType: "text/plain" },
    { key: "docs/sub/movie.mp4", body: "0123456789", contentType: "video/mp4" },
    { key: "docs/safe<script>.txt", body: "safe", contentType: "text/plain" },
    { key: "docs-other/secret.txt", body: "outside" },
  ]);
  bucket.seedDir("docs/empty");
  return bucket;
}

function request(bucket: InMemoryBucket, query: string, method = "GET", headers: Record<string, string> = {}, body?: string) {
  const context = makeContext(new Request(`https://drive.test/share/folder${query}`, { method, headers, body }), { BUCKET: bucket.asBucket() }, { token: "folder" });
  return method === "HEAD" ? onRequestHead(context) : method === "POST" ? onRequestPost(context) : onRequestGet(context);
}

test("folder listing and child preview retain access code, escape names and offer parent navigation", async () => {
  const bucket = fixture();
  const listing = await (await request(bucket, "?code=1234")).text();
  expect(listing).toContain("sub/");
  expect(listing).toContain("empty/");
  expect(listing).toContain("safe&lt;script&gt;.txt");
  expect(listing).not.toContain("outside");
  expect(listing).toContain("path=sub&amp;code=1234");
  const preview = await (await request(bucket, `?code=1234&path=${encodeURIComponent("sub/你好 %.txt")}`)).text();
  expect(preview).toContain("private text");
  expect(preview).toContain("Back to folder");
  expect(preview).toContain("browser");
  expect(preview).toContain("download=1&amp;path=sub%2F");
  expect(await (await request(bucket, "?code=1234&path=empty")).text()).toContain("Empty folder");
});

test.each(["../secret.txt", "/secret.txt", "sub/../../secret.txt", "sub\\secret.txt", "sub//movie.mp4", "_$flaredrive$/storage.json", "sub/./movie.mp4"])("GET and HEAD reject escaped path %s", async (path) => {
  const bucket = fixture();
  const query = `?code=1234&path=${encodeURIComponent(path)}&raw=1`;
  expect((await request(bucket, query)).status).toBe(400);
  expect((await request(bucket, query, "HEAD")).status).toBe(400);
});

test("all child access is gated, supports range, and expires/revokes with the parent share", async () => {
  const bucket = fixture();
  expect(await (await request(bucket, "?path=sub/movie.mp4&raw=1")).text()).not.toContain("0123456789");
  expect((await request(bucket, "?path=sub/movie.mp4&raw=1", "HEAD")).status).toBe(403);
  const range = await request(bucket, "?code=1234&path=sub/movie.mp4&raw=1", "GET", { Range: "bytes=2-5" });
  expect(range.status).toBe(206);
  expect(await range.text()).toBe("2345");
  expect(range.headers.get("Content-Security-Policy")).toBe("sandbox");
  const head = await request(bucket, "?code=1234&path=sub/movie.mp4&raw=1", "HEAD");
  expect(head.headers.get("Content-Type")).toBe("video/mp4");
  expect((await request(bucket, "?code=1234&path=missing")).status).toBe(404);
  bucket.seed([{ key: "_$flaredrive$/shares/folder.json", body: JSON.stringify({ key: "docs", isDir: true, expiresAt: "2000-01-01" }) }]);
  expect((await request(bucket, "?path=sub/movie.mp4&raw=1")).status).toBe(410);
  await bucket.delete("_$flaredrive$/shares/folder.json");
  expect((await request(bucket, "?path=sub/movie.mp4&raw=1")).status).toBe(404);
});

test("extract form returns to the selected child with a cookie scoped to the share", async () => {
  const bucket = fixture();
  const response = await request(bucket, "?path=sub/movie.mp4", "POST", { "Content-Type": "application/x-www-form-urlencoded" }, "code=1234");
  expect(response.headers.get("Location")).toBe("/share/folder?path=sub%2Fmovie.mp4");
  const cookie = response.headers.get("Set-Cookie")!;
  expect(cookie).toContain("Path=/share/folder;");
  expect(await (await request(bucket, "?path=sub/movie.mp4&raw=1", "GET", { Cookie: cookie.split(";")[0] })).text()).toBe("0123456789");
});

test("directory listing paginates and single-file shares reject child paths", async () => {
  const bucket = fixture();
  bucket.seed(Array.from({ length: 205 }, (_, index) => ({ key: `docs/many/${String(index).padStart(3, "0")}.txt`, body: "x" })));
  const first = await (await request(bucket, "?code=1234&path=many")).text();
  expect(first).toContain("000.txt");
  expect(first).not.toContain("204.txt");
  const next = first.match(/href="([^"]*cursor=[^"]*)"/)![1].replaceAll("&amp;", "&");
  const second = await (await request(bucket, next.slice(next.indexOf("?")))).text();
  expect(second).toContain("204.txt");
  bucket.seed([{ key: "_$flaredrive$/shares/folder.json", body: JSON.stringify({ key: "docs/sub/movie.mp4", isDir: false }) }]);
  expect((await request(bucket, "?path=child")).status).toBe(400);
});
