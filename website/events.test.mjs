import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker, { DailyCounts } from "./worker.mjs";
test("only fixed public events reach the daily totals", async () => {
  const db = new DatabaseSync(":memory:");
  const counter = new DailyCounts({
    storage: {
      sql: {
        exec(sql, ...params) {
          const records = db.prepare(sql).all(...params);
          return { toArray: () => records };
        },
      },
    },
  });
  const env = {
    ASSETS: { fetch: () => new Response("static") },
    COUNTS_READ_TOKEN: "test",
    COUNTS: {
      idFromName: (x) => x,
      get: () => ({ fetch: (u, init) => counter.fetch(new Request(u, init)) }),
    },
  };
  const host = "https://davflare.com";
  const post = (data, origin = host) => {
    const body = JSON.stringify(data);
    return worker.fetch(
      new Request(host + "/events", {
        method: "POST",
        body,
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          "Content-Length": String(body.length),
        },
      }),
      env,
    );
  };
  const data = { event: "demo_start", language: "zh", page: "demo" };
  for (let i = 0; i < 2; i++) assert.equal((await post(data)).status, 204);
  for (const extra of [
    { page: "admin" },
    { url: "example" },
    { event: "query" },
    { language: "unknown" },
    { page: "home" },
  ])
    assert.equal((await post({ ...data, ...extra })).status, 400);
  assert.equal((await post(data, "https://other.example")).status, 403);
  assert.equal(
    (await worker.fetch(new Request(host + "/events"), env)).status,
    404,
  );
  const rows = await (
    await worker.fetch(
      new Request(host + "/events", {
        headers: { Authorization: "Bearer test" },
      }),
      env,
    )
  ).json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].hits, 2);
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    "day",
    "event",
    "hits",
    "language",
    "page",
  ]);
  assert.equal(
    await (await worker.fetch(new Request(host + "/zh/"), env)).text(),
    "static",
  );
  db.close();
});

import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
test("browser sends only enumerated counts and never includes user content", async () => {
  const script = readFileSync(new URL("./events.js", import.meta.url), "utf8");
  for (const host of ["davflare.com", "private.test"]) {
    const { window: w } = new JSDOM(
      '<html lang="zh-CN"><body data-page="demo"><input value="private filename"><a href="https://github.com/fanchenggang/Davflare">GitHub</a></body></html>',
      {
        runScripts: "outside-only",
        url: "https://" + host + "/zh/demo/?secret=example",
      },
    );
    const calls = [];
    w.fetch = async (path, init) => {
      calls.push({ path, ...init });
      throw Error("offline");
    };
    w.eval(script);
    const send = (type) => w.document.dispatchEvent(new w.Event(type));
    const link = w.document.querySelector("a");
    link.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
    link.click();
    w.document
      .querySelector("input")
      .dispatchEvent(new w.Event("input", { bubbles: true }));
    for (const event of [
      "demo_complete",
      "demo_start",
      "demo_start",
      "demo_complete",
      "demo_complete",
      "demo_reset",
      "demo_start",
    ])
      send(event);
    assert.deepEqual(
      calls.map((row) => JSON.parse(row.body).event),
      host === "private.test"
        ? []
        : ["page_view", "demo_start", "demo_complete", "demo_start"],
    );
    for (const row of calls) {
      assert.equal(row.path, "/events");
      assert.equal(row.credentials, "omit");
      assert.equal(row.referrerPolicy, "no-referrer");
      assert.deepEqual(JSON.parse(row.body), {
        event: JSON.parse(row.body).event,
        page: "demo",
        language: "zh",
      });
    }
    w.close();
  }
});

import { report } from "./report.mjs";
test("review periods exclude the partial day, preserve unknown baselines and allow negative star growth", () => {
  const [recent, current, previous] = report(
    [
      { day: "2026-05-01", event: "page_view", hits: 4 },
      { day: "2026-05-28", event: "demo_complete", hits: 3 },
      { day: "2026-05-29", event: "demo_complete", hits: 2 },
    ],
    { "2026-05-01": 5, "2026-05-29": 3 },
    "2026-05-29",
  );
  assert.equal(current.netStars, -2);
  assert.equal(current.pageViews, 4);
  assert.equal(recent.completions, 3);
  assert.equal(previous.netStars, null);
  assert.equal(previous.pageViews, null);
  assert.equal(previous.daysWithCounts, 0);
});
