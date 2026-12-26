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
