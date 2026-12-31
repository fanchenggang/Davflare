// Public website only. The singleton stores daily totals, never individual events.
import { ids } from "../shared/i18n/resolve.mjs";
import { categories } from "./content.mjs";
// Keep old clients and the guide index valid. Article IDs come only from the static catalog.
const pages = new Set([
  "home", "demo", "deploy", "guide", "feature",
  ...categories.flatMap(({ entries }) => entries.map(([id]) => "guide:" + id)),
]);
const events = new Set([
  "page_view",
  "demo_start",
  "demo_complete",
  "github_click",
  "sponsor_click",
  "deploy_click",
]);

export class DailyCounts {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS totals (day TEXT, page TEXT, language TEXT, event TEXT, hits INTEGER NOT NULL, PRIMARY KEY(day,page,language,event))",
    );
  }
  async fetch(request) {
    if (request.method === "GET") {
      return Response.json(
        this.sql
          .exec(
            "SELECT * FROM totals WHERE day>=date('now','-90 days') ORDER BY day DESC, page, language,event",
          )
          .toArray(),
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const { page, language, event } = await request.json();
    if (this.cleanedDay !== new Date().toISOString().slice(0, 10)) {
      this.sql.exec("DELETE FROM totals WHERE day<date('now','-90 days')");
      this.cleanedDay = new Date().toISOString().slice(0, 10);
    }
    this.sql.exec(
      "INSERT INTO totals VALUES (date('now'),?,?,?,1) ON CONFLICT(day,page,language,event) DO UPDATE SET hits=hits+1",
      page,
      language,
      event,
    );
    return new Response(null, { status: 204 });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Serve the host proof only at the matching root URL, outside the static bundle.
    if (url.pathname.startsWith("/indexnow-")) {
      const key = env.INDEXNOW_KEY;
      if (url.origin !== "https://davflare.com" || !key ||
          url.pathname !== `/indexnow-${key}.txt` || url.search ||
          !["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 404 });
      return new Response(request.method === "HEAD" ? null : key, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex",
        },
      });
    }
    if (url.pathname !== "/events") return env.ASSETS.fetch(request);
    const empty = (status) =>
      new Response(null, { status, headers: { "Cache-Control": "no-store" } });
    if (url.search || !env.COUNTS || env.DISABLE_COUNTS === "1")
      return empty(404);
    const counter = () => env.COUNTS.get(env.COUNTS.idFromName("site"));
    if (request.method === "GET") {
      if (
        !env.COUNTS_READ_TOKEN ||
        request.headers.get("Authorization") !==
          "Bearer " + env.COUNTS_READ_TOKEN
      )
        return empty(404);
      return counter().fetch("https://counter.internal/");
    }
    if (
      request.method !== "POST" ||
      request.headers.get("Origin") !== url.origin
    )
      return empty(403);
    if (request.headers.get("Content-Type") !== "application/json")
      return empty(415);
    const size = Number(request.headers.get("Content-Length"));
    if (!size || size > 160) return empty(413);
    const data = await request.json().catch(() => null);
    if (
      !data ||
      Object.keys(data).length !== 3 ||
      !pages.has(data.page) ||
      !events.has(data.event) ||
      !ids.includes(data.language) ||
      (data.event.startsWith("demo_") && data.page !== "demo")
    )
      return empty(400);
    return counter().fetch("https://counter.internal/", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },
};
