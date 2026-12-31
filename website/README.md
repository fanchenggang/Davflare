# Davflare website

[Build and preview](../docs/self-host.md) · [Animated tour](../docs/screenshots/demo.gif) · [Social preview](../docs/screenshots/social.png)

## Publish the product site

### Seven-language review

Run `npm run test:site:i18n` from the repository root. The review build writes 196 indexable pages and 21 public sample pages to `redesign-artifacts/i18n/site/` and checks locale navigation, SEO, path prefixes, guide anchors, clipboard failure and the four interactive demos in JSDOM. Serve that directory over loopback for browser review. The release build follows `released` and writes the same pages to `dist-site/`. The five new README files link to their intended public URLs. Publish those links only after the corresponding website and sponsor routes are available.

The seven `field-notes/` examples use the product’s Markdown renderer with fictional notes. The directory and the two articles per language are deliberately marked `noindex,follow` and omitted from the sitemap.

After reviewing content changes, run `node website/build.mjs --record-date=YYYY-MM-DD` from the repository root with the actual publication date. Review and commit the changed entries in `website/lastmod.json`. Normal builds verify the content hashes without advancing dates. CSS and script cache versions are independent of the sitemap dates.

Translations are in `website/locales/`. Only the active language's demo dictionary is embedded. English and Simplified Chinese retain the shared bilingual PDF. The other five examples are in `website/samples/`. Regenerate samples with `python website/sample-pdf.py` on Windows with ReportLab and the listed fonts. Review the resulting PDFs visually before committing them.

Run `node --test website/guides.test.mjs website/events.test.mjs` to check source revisions, README navigation, command samples, message coverage, event privacy and reporting. Every report window includes subtotals by language. A missing observation window returns null for each language.

[English](https://davflare.com/) · [中文](https://davflare.com/zh/) · [Demo](https://davflare.com/zh/demo/)

The Sponsor registration form is served by a separate Worker under `https://davflare.com/sponsor/`. Keep the page and center links under that path.

The official site uses the `davflare-site` Worker with static assets and an isolated counter at `/events`. Cloudflare Workers Builds watches the GitHub repository’s `main` branch. Changes to `website/*` (except this README), `docs/screenshots/*` or `public/logo144.png` trigger a production build. Branch previews are disabled. The Git connection and watch paths live in the Worker’s **Settings → Build**.

| Setting | Value |
| --- | --- |
| Root directory | `website` |
| Build | `cd .. && node website/build.mjs` |
| Deploy | `npx --yes wrangler@4.152.0 deploy --config wrangler.toml` |

The site build copies the offline badge UI and verifier from `website/sponsor/`. Keep the extension copies in sync when changing the public key or registration links.

Keep the Wrangler version in the dashboard aligned with the repository when upgrading. If a new asset comes from outside the watched paths, update the watch paths too.

### Manual recovery

From a clean checkout of `main`, sign in to the Cloudflare account that owns `davflare.com` and run these commands at the repository root.

```sh
npm ci
npm run build:site
npx wrangler deploy --config website/wrangler.toml --dry-run
npx wrangler deploy --config website/wrangler.toml
```

Wrangler publishes the static files from `dist-site/` alongside `website/worker.mjs`. A GitHub Pages build publishes the static files alone. The root `wrangler.toml` deploys the private drive as a separate Worker. Existing Pages projects use `pages/wrangler.toml`. For a fork, change the Worker name and custom domains before deploying. The manual GitHub Pages workflow remains available as an alternative after enabling Pages for GitHub Actions.

**Description**
Self-hosted cloud drive on Cloudflare R2 or Docker with S3. WebDAV, Obsidian publishing, independent bookmarks and AI-assisted organization.

**Additional topics**
`obsidian` `bookmark-manager` `image-hosting` `mcp-server` `file-sharing` `s3` `docker`

**Launch checklist**

- Use the [Workers deploy button and Pages migration guide](../docs/deploy.md) in deployment announcements.
- Record a two-device Obsidian sync and publish only the public notes.
- Show WebDAV bookmark sync and JSON export in a separate walkthrough.
- Compare anonymous event totals with GitHub star snapshots and confirmed sponsorship totals every two weeks. Visitor identities and referral URLs are outside this report.

## Localized guides and search

The site imports the release list from `shared/i18n/locales.mjs`. After reviewing changes to this file or its resolver, run `node website/validate.mjs --snapshot` and include `website/locale-revisions.json` in the same change. CI checks the snapshot and its location puts the change under the website build watch path. The repository does not configure the dashboard itself. See the [locale workflow](../docs/i18n.md).

Install dependencies with `npm ci` from the repository root. Run `npm run build:site` and then `node website/check.mjs`. The second command checks the built sitemap, titles, descriptions, canonical URLs, language pairs, structured data, links, anchors and assets. The separate lockfile in `website/` lets Workers Builds and the manual Pages workflow install only the Markdown renderer. Leave automatic dependency installation enabled for the website root.

Add Markdown files with matching filenames under each language in `website/guides/`. Start with one plain-text H1, a plain-text summary paragraph and H2 sections, separated by blank lines. Register the slug, feature and icon in `website/content.mjs`. The first entry for each feature receives its main guide link. Each build generates all seven indexes, tables of contents, related links and sitemap entries. Keep assets and links relative so the Pages subpath preview works.

### Search console and domain settings

- For URL-prefix verification, set the public meta tag content in the Workers **build environment** as `GOOGLE_SITE_VERIFICATION` or `BING_SITE_VERIFICATION`. Rebuild and verify the root homepage. Domain verification via DNS can also be used. Never put an account credential here.
- Submit `https://davflare.com/sitemap.xml` to the verified properties after publishing. Inspect the homepages and a translated guide pair. Compare non-brand impressions and clicks by page and language over the next 28 days.
- The canonical host is `davflare.com`. In Cloudflare Single Redirects, match `(http.host eq "www.davflare.com") or (http.host eq "davflare.com" and not ssl)` and redirect to `concat("https://davflare.com", http.request.uri.path)` with status 301 and query preservation enabled. Check a nested guide path with a query. Keep the apex sponsor route on its dedicated Worker. Static [asset redirects](https://developers.cloudflare.com/workers/static-assets/redirects/) do not match source domains.

## Anonymous product site counts

For guide articles, the build emits a fixed page ID such as `guide:webdav-server` from the shared catalog. The report shows views and clicks by guide across languages. Historical `guide` totals and guide index visits are included only in overall and language totals. These counts include all traffic sources. Use Search Console separately for search performance.

Only the two official website hosts send events. A request contains three enum values, `page`, `event` and `language`. No credentials or referrer are sent. The site stores UTC daily totals in the `DailyCounts` SQLite Durable Object. It does not store IP addresses, cookies, raw request bodies, file names, URLs or search terms. Older totals are pruned on the next write after 90 full days. Keep request logging off and review any account-level logging separately. A disabled or unavailable counter cannot block navigation.

Run `node --test website/events.test.mjs` and `npx wrangler deploy -c website/wrangler.toml --dry-run` before publishing. Maintain the separate `/sponsor/*` route. The migration tag creates the counter on first deployment. Set a private random `COUNTS_READ_TOKEN` as a Worker secret for a maintainer. Without it, GET returns 404. Set `DISABLE_COUNTS=1` to stop reading and writing, and omit the events script to stop sending. Preserve the binding and migration when rolling back the frontend.

For local reporting, use a private directory outside this repository. Read the official `/events` endpoint with a Bearer token from a trusted client and save the returned aggregate JSON as `counts.json`. Keep a separate `stars.json` object mapping UTC dates to observed GitHub star totals. For example, `{"2026-05-01":10,"2026-05-29":13}` uses fictional snapshots. Run `node website/report.mjs /private/counts.json /private/stars.json 2026-05-29` with the first day **excluded** from the report as the final argument. The default excludes today.

Record snapshots every 14 days. Compare the last 28 complete days with the preceding 28. Match the dates to the sponsor admin report. Missing star snapshots and empty windows are unknown. Check daysWithCounts for partial data and document outages or campaigns before comparing. Counts include repeated visits and can include bots. Demo starts and completions count once per guided task round. Clicks indicate outbound intent only. A GitHub click cannot establish a Star, a successful deployment or a payment.

## IndexNow for davflare.com

The IndexNow workflow runs on main when the published inventory in
`website/lastmod.json` changes. It waits for the official Cloudflare check,
compares page fingerprints with the last successful notification, then verifies
the public proof file, sitemap and changed HTML before posting to IndexNow.
Removed URLs must leave the sitemap and return a permanent redirect, 404 or 410.
CSS or script cache changes alone do not trigger notifications.

Store the same random 32-character lowercase hexadecimal `INDEXNOW_KEY` in
GitHub Actions and the **davflare-site** Worker secrets. The Worker serves
the exact proof URL at the site root. Keep the value out of commits and logs.

For a local preview run `BASE_SHA=<full-commit> node website/indexnow.mjs`.
To backfill, run **Actions → IndexNow → Run workflow** on the deployed main
commit with the previous published SHA. Select additions only for new URLs
without edits or removals. For a failed notification, rerun its workflow
after checking the deployment and response. HTTP 202 means key verification
is pending. Check the [Bing IndexNow report](https://www.bing.com/webmasters/indexnow?siteUrl=https://davflare.com/)
for processing. Acceptance does not guarantee indexing.
