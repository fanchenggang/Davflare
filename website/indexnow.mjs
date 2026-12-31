// Run from the repository root after the public Worker has deployed.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { fingerprint } from "./lastmod.mjs";

const origin = "https://davflare.com/";
const endpoint = "https://api.indexnow.org/indexnow";

export function changes(before, after, additionsOnly = false) {
  const paths = new Set([...Object.keys(after), ...Object.keys(before)]);
  const result = [];
  for (const path of paths) {
    if (!/^(?:[a-z0-9-]+\/)*$/.test(path)) throw Error("Invalid site path");
    const old = before[path]?.[1];
    const current = after[path]?.[1];
    if (old === current || (additionsOnly && old)) continue;
    result.push({ url: origin + path, hash: current });
  }
  return result;
}

const send = (url, options) => fetch(url, options ?? {
  redirect: "manual", signal: AbortSignal.timeout(15000),
});

async function verifyLive(pages, key, keyLocation, request) {
  const proof = await request(keyLocation);
  if (proof.status !== 200 || (await proof.text()).trim() !== key)
    throw Error("IndexNow host verification file is not live");
  const sitemap = await request(origin + "sitemap.xml");
  if (sitemap.status !== 200) throw Error("Sitemap unavailable");
  const listed = new Set(Array.from((await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]));
  if (!listed.has(origin)) throw Error("Unexpected sitemap");
  for (let i = 0; i < pages.length; i += 6) {
    await Promise.all(pages.slice(i, i + 6).map(async ({ url, hash }) => {
      const page = await request(url);
      if (!hash) {
        if (listed.has(url) || ![301, 308, 404, 410].includes(page.status))
          throw Error("Removal is not live: " + url);
        return;
      }
      if (!listed.has(url) || page.status !== 200 || fingerprint(await page.text()) !== hash)
        throw Error("Content is not live: " + url);
    }));
  }
}

export async function notify(pages, key, request = send, attempts = 1) {
  if (!pages.length) return;
  if (!/^[a-f0-9]{32}$/.test(key ?? "")) throw Error("Missing or invalid INDEXNOW_KEY");
  const keyLocation = origin + "indexnow-" + key + ".txt";
  // A successful build may precede edge propagation. Retry reads only, never
  // replay a POST with an unknown outcome.
  for (let attempt = 1; ; attempt++) {
    try {
      await verifyLive(pages, key, keyLocation, request);
      break;
    } catch (error) {
      if (attempt >= attempts) throw error;
      console.log("Waiting for the public site to serve the new release");
      await sleep(10000);
    }
  }
  for (let i = 0; i < pages.length; i += 10000) {
    const urlList = pages.slice(i, i + 10000).map(page => page.url);
    const response = await request(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ host: "davflare.com", key, keyLocation, urlList }),
    });
    if (![200, 202].includes(response.status)) throw Error("IndexNow HTTP " + response.status);
    console.log(`IndexNow HTTP ${response.status}, ${urlList.length} URLs` +
      (response.status === 202 ? " (key validation pending)" : ""));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.env.BASE_SHA;
  if (!/^[0-9a-f]{40}$/.test(base ?? "")) throw Error("Expected a full baseline commit SHA");
  const before = JSON.parse(execFileSync("git", ["show", base + ":website/lastmod.json"], { encoding: "utf8" }));
  const after = JSON.parse(readFileSync("website/lastmod.json", "utf8"));
  const pages = changes(before, after, process.env.ADDITIONS_ONLY === "true");
  console.log(`IndexNow candidates since ${base}: ${pages.length}`);
  for (const page of pages) console.log(page.hash ? "Publish" : "Remove", page.url);
  if (process.argv.includes("--send")) {
    await notify(pages, process.env.INDEXNOW_KEY, send, 6);
  }
}
