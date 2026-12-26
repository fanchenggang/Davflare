import { vi } from "vitest";
import worker from "../../../worker";
import { routes } from "../../../worker/routes";
import { putHostnameIndex } from "../../../functions/_sites";
import { saveFeatureFlags, DEFAULT_FEATURE_FLAGS } from "../../../functions/_flags";
import { InMemoryBucket } from "../testInMemoryBucket";

const origin = "https://drive.example.org";
function instance() {
  const bucket = new InMemoryBucket();
  const assets = vi.fn(async (_asset: Request) => new Response("drive UI"));
  const env = {
    BUCKET: bucket.asBucket(),
    WEBDAV_USERNAME: "owner",
    WEBDAV_PASSWORD: "local-only",
    SITES_HOST: "sites.example.org",
    ASSETS: { fetch: assets } as unknown as Fetcher,
  };
  const send = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(new URL(path, origin), init), env);
  return { bucket, env, assets, send };
}

test("the native route table registers every API module and method", () => {
  const modules = import.meta.glob<Record<string, unknown>>(
    "../../../functions/api/[a-z]*.ts", { eager: true }
  );
  const paths = Object.keys(modules).map((key) => key.replace(/^.*\/functions|\.ts$/g, ""));
  expect(paths.sort()).toEqual([...routes.keys()].filter((key) => key.startsWith("/api/")).sort());
  for (const [file, mod] of Object.entries(modules)) {
    const path = file.replace(/^.*\/functions|\.ts$/g, "");
    const handlers = Object.entries(mod).filter(([name]) => name.startsWith("onRequest"));
    const methods = routes.get(path)!;
    expect(handlers.length).toBeGreaterThan(0);
    expect(Object.keys(methods)).toHaveLength(handlers.length);
    for (const [name, handler] of handlers) {
      expect(methods[name.slice("onRequest".length).toUpperCase() || "*"], file).toBe(handler);
    }
  }
});

test("only drive assets reach ASSETS, even when a site shadows a built filename", async () => {
  const { send, assets, bucket, env } = instance();
  await putHostnameIndex(env.BUCKET, "blog.example.org", "demo");
  bucket.seed([{ key: "sites/demo/favicon.png", body: "site icon" }]);
  expect(await (await send("https://blog.example.org/favicon.png")).text()).toBe("site icon");
  expect((await send("https://sites.example.org/")).status).toBe(404);
  expect((await send("https://sites.example.org/api/storage")).status).toBe(404);
  expect(assets).not.toHaveBeenCalled();
  expect(await (await send("/favicon.png")).text()).toBe("drive UI");
  expect(assets).toHaveBeenCalledTimes(1);
});

test("protocol routes, malformed tokens and unknown API paths cannot fall through to HTML", async () => {
  const { send, assets, env } = instance();
  const badMethod = await send("/api/list/", { method: "POST" });
  expect(badMethod.status).toBe(405);
  expect(badMethod.headers.get("Allow")).toBe("GET");
  for (const path of ["/api", "/api/constructor", "/api/list/sub", "/mcp/extra", "/share", "/collect/missing/part"]) {
    expect((await send(path)).status, path).toBe(404);
  }
  expect((await send("/share/%XX")).status).toBe(400);
  const disabled = await send("/api/mounts/manage");
  expect(disabled.status).toBe(404);
  expect(await disabled.json()).toEqual({ code: "DISABLED" });
  expect((await send("/mcp/", { method: "OPTIONS" })).status).toBe(204);
  expect((await send("/webdav/", { method: "PROPFIND" })).status).toBe(401);
  await saveFeatureFlags(env.BUCKET, { ...DEFAULT_FEATURE_FLAGS, webdav: false, mcp: false });
  expect((await send("/webdav/", { method: "PROPFIND" })).status).toBe(404);
  expect((await send("/mcp", { method: "POST" })).status).toBe(404);
  expect(assets).not.toHaveBeenCalled();
});

test("session credentials are forwarded only for the authenticated request", async () => {
  const { send } = instance();
  const headers = { Origin: origin, "X-Davflare-UI": "1" };
  const login = await send("/api/session", {
    method: "POST", headers: { ...headers, Authorization: "Basic " + btoa("owner:local-only") },
  });
  expect(login.status).toBe(200);
  const { nonce } = await login.json() as { nonce: string };
  const cookie = login.headers.get("Set-Cookie")!.split(";")[0];
  const session = { ...headers, Cookie: cookie, Authorization: "Session " + nonce };
  const responses = await Promise.all([
    send("/api/storage", { headers: session }),
    send("/api/storage"),
    send("/api/storage", { headers: { ...session, Origin: "https://other.example.org" } }),
  ]);
  expect(responses.map((res) => res.status)).toEqual([200, 401, 401]);
});

test("the Pages adapter sends only static requests back to Pages", async () => {
  const { onRequest } = await import("../../../pages/functions/[[path]]");
  const { env, assets } = instance();
  const run = (path: string) => onRequest({
    request: new Request(origin + path), env, next: assets,
  } as unknown as Parameters<typeof onRequest>[0]);
  expect((await run("/api/storage")).status).toBe(401);
  expect(assets).not.toHaveBeenCalled();
  expect(await (await run("/")).text()).toBe("drive UI");
  expect(assets).toHaveBeenCalledOnce();
});
