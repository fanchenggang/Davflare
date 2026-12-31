// Isolated loopback integration smoke test. Never inherit the operator's storage settings.
import { S3Client, CreateBucketCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { coreReady } from "./setup.mjs";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { createServer } from "node:net";
const directory = await mkdtemp(tmpdir() + "/davflare-check-");
async function freePort() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  return port;
}
const port = await freePort();
const base = "http://127.0.0.1:" + port;
const password = randomUUID();
const headers = { Authorization: "Basic " + Buffer.from("test:" + password).toString("base64") };
const env = {
  PATH: process.env.PATH,
  HOME: directory,
  PORT: String(port),
  AWS_ACCESS_KEY_ID: "test",
  AWS_SECRET_ACCESS_KEY: "test",
  AWS_REGION: "us-east-1",
  S3_BUCKET: "davflare-check-" + randomUUID(),
  WEBDAV_USERNAME: "test",
  WEBDAV_PASSWORD: password,
  PUBLIC_ORIGIN: base,
};
const start = async (callback) => {
  const p = spawn(process.execPath, ["deployment/server.mjs"], { env, stdio: "inherit" });
  try {
    for (let i = 0; i < 100; i++) {
      if (p.exitCode !== null) throw Error("Server terminated");
      const res = await fetch(base + "/").catch(() => null);
      if (res?.ok) break;
      await wait(100);
    }
    assert.equal((await fetch(base + "/api/setup")).status, 401);
    assert.ok(coreReady(await (await fetch(base + "/api/setup", { headers })).json()));
    await callback();
  } finally {
    if (p.exitCode === null) {
      p.kill();
      await once(p, "exit");
    }
  }
};
let moto, client;
try {
  const missing = spawnSync(process.execPath, ["deployment/server.mjs"], {
    env: { ...env, S3_BUCKET: "" },
    timeout: 5000,
    encoding: "utf8",
  });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Set S3_BUCKET/);
  console.log("PASS missing S3 bucket prevents startup");
  const mockPort = await freePort();
  env.S3_ENDPOINT = "http://127.0.0.1:" + mockPort;
  moto = spawn("moto_server", ["-H", "127.0.0.1", "-p", String(mockPort)], {
    env,
    stdio: "ignore",
  });
  await once(moto, "spawn");
  for (let i = 0; i < 100; i++) {
    if (moto.exitCode !== null) throw Error("S3 test server terminated");
    if ((await fetch(env.S3_ENDPOINT).catch(() => null))?.ok) break;
    await wait(100);
  }
  client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: true,
    region: env.AWS_REGION,
    credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY },
  });
  await client.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
  await start(async () => {
    assert.equal(
      (await fetch(base + "/webdav/check.txt", { method: "PUT", headers, body: "persist" })).status,
      201,
    );
    const scoped = await fetch(base + "/api/keys", {
      method: "POST", headers,
      body: JSON.stringify({ policyName: "monitor", policy: {
        directories: ["inbox"], permissions: ["read", "modify", "share"], confirm: false,
      } }),
    });
    assert.equal(scoped.status, 200);
    const { key } = await scoped.json();
    const action = async (name, args = {}) => {
      const res = await fetch(base + "/api/actions", {
        method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ action: name, args }),
      });
      assert.equal(res.status, 200);
      return res.json();
    };
    const created = await action("schedule_create", { event: "expiring", intervalMinutes: 5 });
    assert.equal(created.results[0].ok, true);
    assert.equal((await action("schedule_tick"))[0].last.count, 0);
    assert.equal((await action("job_list")).items[0].state, "done");
    console.log("PASS scoped API key, external scheduler and job log on S3");
    const child = spawn(process.execPath, ["scripts/storage-share-e2e.mjs"], {
      env: { ...env, BASE: base, WEBDAV_USER: "test", WEBDAV_PASS: password },
      stdio: "inherit",
    });
    assert.equal((await once(child, "exit"))[0], 0);
  });
  await start(async () =>
    assert.equal(await (await fetch(base + "/webdav/check.txt", { headers })).text(), "persist"),
  );
  const stored = await client.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: "check.txt" }));
  assert.equal(await stored.Body.transformToString(), "persist");
  console.log("PASS restart and storage in the S3 bucket");
} finally {
  client?.destroy();
  if (moto?.pid && moto.exitCode === null) {
    moto.kill();
    await once(moto, "exit");
  }
  await rm(directory, { recursive: true, force: true });
}
