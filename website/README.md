# Davflare website

[Build and preview](../docs/self-host.md) · [Animated tour](../docs/screenshots/demo.gif) · [Social preview](../docs/screenshots/social.png)

## Publish the product site

[English](https://davflare.com/) · [中文](https://davflare.com/zh/) · [Demo](https://davflare.com/zh/demo/)

The Sponsor registration form is served by a separate Worker under `https://davflare.com/sponsor/`. Keep the page and center links under that path.

The official site uses the `davflare-site` Worker with static assets only. Cloudflare Workers Builds watches the GitHub repository’s `main` branch. Changes to `website/*` (except this README), `docs/screenshots/*` or `public/logo144.png` trigger a production build. Branch previews are disabled. The Git connection and watch paths live in the Worker’s **Settings → Build**.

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

Only `dist-site/` is published. The root `wrangler.toml` deploys the private drive as a separate Worker. Existing Pages projects use `pages/wrangler.toml`. For a fork, change the Worker name and custom domains before deploying. The manual GitHub Pages workflow remains available as an alternative after enabling Pages for GitHub Actions.

**Description**
Self-hosted cloud drive on Cloudflare R2 or Docker with S3. WebDAV, Obsidian publishing, independent bookmarks and AI-assisted organization.

**Additional topics**
`obsidian` `bookmark-manager` `image-hosting` `mcp-server` `file-sharing` `s3` `docker`

**Launch checklist**

- Use the [Workers deploy button and Pages migration guide](../docs/deploy.md) in deployment announcements.
- Record a two-device Obsidian sync and publish only the public notes.
- Show WebDAV bookmark sync and JSON export in a separate walkthrough.
- Track unique visitors, stars, forks and referral sources every two weeks. Do not collect drive or extension user activity.

## Bilingual guides and search

Install dependencies with `npm ci` from the repository root. Run `npm run build:site` and then `node website/check.mjs`. The second command checks the built sitemap, titles, descriptions, canonical URLs, language pairs, structured data, links, anchors and assets. The separate lockfile in `website/` lets Workers Builds and the manual Pages workflow install only the Markdown renderer. Leave automatic dependency installation enabled for the website root.

Add paired Markdown files under `website/guides/en/` and `website/guides/zh/` with the same filename. Start with one plain-text H1, a plain-text summary paragraph and H2 sections, separated by blank lines. Register the slug, feature and icon in `website/guides.mjs`. The first entry for each feature receives its main guide link. Each build generates both indexes, tables of contents, related links and sitemap entries. Keep assets and links relative so the Pages subpath preview works.

### Search console and domain settings

- For URL-prefix verification, set the public meta tag content in the Workers **build environment** as `GOOGLE_SITE_VERIFICATION` or `BING_SITE_VERIFICATION`. Rebuild and verify the root homepage. Domain verification via DNS can also be used. Never put an account credential here.
- Submit `https://davflare.com/sitemap.xml` to the verified properties after publishing. Inspect the homepages and a translated guide pair. Compare non-brand impressions and clicks by page and language over the next 28 days.
- The canonical host is `davflare.com`. In Cloudflare Single Redirects, match `http.host eq "www.davflare.com"` and redirect to `concat("https://davflare.com", http.request.uri.path)` with status 301 and query preservation enabled. Check a nested guide path with a query. Keep the apex sponsor route on its dedicated Worker. Static [asset redirects](https://developers.cloudflare.com/workers/static-assets/redirects/) do not match source domains.
