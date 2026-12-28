// @vitest-environment node
import { sign } from "node:crypto";
import { vi } from "vitest";
import { InMemoryBucket } from "../testInMemoryBucket";
import { handleRequest } from "../../../worker";

// Exercise the real verifier with a throwaway signing pair, never a production key.
const pair = await vi.hoisted(async () => (await import("node:crypto")).generateKeyPairSync("ed25519"));
vi.mock("../../../extension/sponsorPublic.js", () => ({
  sponsorPublicKey: pair.publicKey.export({ format: "jwk" }).x,
}));

const path = "_$flaredrive$/sponsor.json";
const origin = "https://drive.example.org";
const headers = { Authorization: "Basic " + btoa("owner:test"), "X-Davflare-UI": "1" };
function fixture() {
  const bucket = new InMemoryBucket();
  const env = { BUCKET: bucket.asBucket(), WEBDAV_USERNAME: "owner", WEBDAV_PASSWORD: "test" };
  const send = (route: string, init: RequestInit = {}) =>
    handleRequest(
      new Request(origin + route, { headers, ...init }),
      env,
      async () => new Response("UI"),
    );
  const badge = (method = "GET", body?: string) => send("/api/sponsor", { method, body });
  return { bucket, send, badge };
}

function signedKey() {
  const payload = { aud: "davflare-sponsor", id: crypto.randomUUID() };
  const data = "DFSP1." + Buffer.from(JSON.stringify(payload)).toString("base64url");
  return data + "." + sign(null, Buffer.from(data), pair.privateKey).toString("base64url");
}

test("a session can activate once, another client sees status only and can remove it", async () => {
  const { send, badge, bucket } = fixture();
  expect(await (await badge()).json()).toEqual({ active: false });
  const login = await send("/api/session", { method: "POST", headers: { ...headers, Origin: origin } });
  const cookie = login.headers.get("Set-Cookie")!.split(";")[0];
  const { nonce } = (await login.json()) as { nonce: string };
  const sponsorKey = signedKey();
  const result = await send("/api/sponsor", {
    method: "PUT",
    body: JSON.stringify({ sponsorKey }),
    headers: { ...headers, Cookie: cookie, Authorization: "Session " + nonce, Origin: origin },
  });
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ active: true });
  const stored = await bucket.asBucket().get(path);
  expect(await stored!.json()).toEqual({ version: 1, sponsorKey, activatedAt: expect.any(String) });
  const other = await badge();
  expect(other.headers.get("Cache-Control")).toContain("no-store");
  expect(await other.json()).toEqual({ active: true });
  expect((await badge("PUT", JSON.stringify({ sponsorKey: "invalid" }))).status).toBe(400);
  expect(await (await badge()).json()).toEqual({ active: true });
  expect(await (await badge("DELETE")).json()).toEqual({ active: false });
  expect(await bucket.asBucket().get(path)).toBeNull();
  expect(await (await badge()).json()).toEqual({ active: false });
});

test("rejects unauthenticated access, API keys, non-UI writes and invalid records", async () => {
  const { send, badge, bucket } = fixture();
  for (const method of ["GET", "PUT", "DELETE"]) {
    for (const Authorization of ["", "Bearer sample", "Basic " + btoa("owner:wrong")]) {
      expect((await send("/api/sponsor", { method, headers: { Authorization } })).status).toBe(401);
    }
  }
  expect(
    (await send("/api/sponsor", { method: "DELETE", headers: { Authorization: headers.Authorization } }))
      .status,
  ).toBe(403);
  expect((await badge("POST")).status).toBe(405);
  expect((await badge("PUT", "{")).status).toBe(400);
  expect(
    (await send("/api/sponsor", { method: "PUT", headers: { ...headers, "Content-Length": "2048" } }))
      .status,
  ).toBe(413);
  for (const body of [
    "{",
    JSON.stringify({ version: 1, active: true, sponsorKey: "invalid" }),
    "x".repeat(1025),
  ]) {
    bucket.seed([{ key: path, body }]);
    expect(await (await badge()).json()).toEqual({ active: false });
  }
});

test("file listing, WebDAV and share links cannot expose the stored key", async () => {
  const { send, bucket } = fixture();
  const sponsorKey = signedKey();
  bucket.seed([{ key: path, body: JSON.stringify({ version: 1, sponsorKey }) }]);
  const listing = await send("/webdav/", { method: "PROPFIND", headers: { ...headers, Depth: "1" } });
  expect(listing.status).toBe(207);
  expect(await listing.text()).not.toContain("_$flaredrive$");
  for (const method of ["GET", "DELETE", "PUT"]) {
    const res = await send("/webdav/" + path, { method });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await res.text()).not.toContain(sponsorKey);
  }
  const link = await send("/api/shares", { method: "POST", body: JSON.stringify({ key: path }) });
  expect(link.status).toBe(400);
  expect(await bucket.asBucket().get(path)).not.toBeNull();
});
