# Deploy

[English](deploy.md) | [中文](deploy.zh-CN.md)

[Guided deployment, Docker, S3 and upgrades](self-host.md) · [Storage adapters](../adapters/README.md)

← [README](../README.md)

## Deploy to Workers (default)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

1. Enable [Cloudflare R2](https://dash.cloudflare.com/), click the button, connect GitHub and confirm the Worker name. The button uses the public repository’s default branch.
2. Create or select a **private** R2 bucket bound as `BUCKET`. Set the secrets `WEBDAV_USERNAME` and `WEBDAV_PASSWORD` for the owner account shared by the web app and WebDAV. Use a unique password.
3. Check the build command `npm run build` and deploy command `npm run deploy`, then deploy. If the setup form skips the secrets, add both under **Settings → Variables and Secrets** on the Worker and redeploy.
4. Sign in at the assigned `*.workers.dev` address. Visit `/#/setup` to check R2 and WebDAV before connecting domains and clients.

The [official deploy button](https://developers.cloudflare.com/workers/platform/deploy-buttons/) reads the bucket binding from the root `wrangler.toml` and secret names from `.dev.vars.example`. For a manual Git connection, use the repository root and the same commands in Workers Builds. We recommend Node.js 24. Use separate buckets, credentials and domains for previews.

## Workers CLI

Run commands at the repository root. Check `name` and `bucket_name` in `wrangler.toml`. For a new bucket, run `npx wrangler r2 bucket create webdav` after login. For an existing drive, use its bucket name and skip creation.

```sh
npm ci
npx wrangler login
npm run build
npm run deploy -- --dry-run
```

For the first deployment, create a private dotenv file outside the repository with two lines, `WEBDAV_USERNAME=...` and `WEBDAV_PASSWORD=...`. Fill in the credentials and substitute the actual file path.

```sh
npm run deploy -- --secrets-file /private/path/davflare.env
```

For updates run `npm run build && npm run deploy`. Rotate the password with `npx wrangler secret put WEBDAV_PASSWORD`. Keep credentials out of `vars`, source code and Git. Use `.dev.vars` for local development only.

The native `fetch` entry point in `worker/index.ts` uses `worker/routes.ts` to dispatch by path and method directly to business logic in `functions/`. Workers needs no Pages compilation. Keep `assets.run_worker_first = true` so hostname isolation, passwords and feature gates run before static files. The drive uses hash routing. Unknown API paths return 404. Static file requests also invoke the Worker and count toward [Workers usage](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).

## Keep using Pages

Keep your Pages project, domains and R2 bucket. Transfer any configuration changes to `pages/wrangler.toml` and check the project name, bucket, service bindings and variables. `pages/functions/[[path]].ts` delegates to the same router and hands drive assets back to Pages.

- **Git integration**. Set the Pages root directory to `pages`, framework preset to None, build command to `cd .. && npm ci && npm run build:pages` and output directory to `build` relative to `pages/`. Set both login secrets on the Pages project, check production and preview separately, then redeploy.
- **CLI**. After logging in with Wrangler, run these commands from the repository root. The deploy script switches to `pages/` to select its own configuration.

```sh
npm ci
npm run build:pages
npm run deploy:pages
```

## Move an existing Pages drive to Workers

1. Record existing DNS, domain bindings, variables and secret sources. Test the Worker with a separate bucket and temporary hostname. Pause writes and finish or cancel multipart uploads before cutover to avoid concurrent writers running different versions.
2. Bind the production Worker to the original `BUCKET`. Restore the separate `HISTORY` bucket, original `MOUNTS_KEY`, service bindings, login secrets and `SITES_HOST` where applicable. No R2 copy is needed. Check `/#/setup`, existing shares, bookmarks, uploads, downloads and WebDAV.
3. Follow the [Cloudflare domain migration guide](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains) for the drive, sites and each custom hostname. An existing Pages CNAME can block dashboard cutover. Consider testing with a temporary Worker Route first. Plan for a possible interruption and record how to roll back.
4. A `*.pages.dev` address does not automatically forward to `*.workers.dev`. Keep Pages available with controlled writes for old URLs or update clients and shared links. Retain the Pages deployment until verified. To roll back, pause writes and remove the temporary route or restore the original domain bindings and DNS. Deployment rollback does not undo R2 writes.

## Local development and options

Copy `.dev.vars.example` to `.dev.vars` in the root for Workers or `pages/.dev.vars` for Pages. Fill in local test credentials. Both modes use simulated local R2.

| Target | Run from the repository root | Default port |
| --- | --- | --- |
| Workers | `npm run build && npm run dev` | 8787 |
| Pages | `npm run build:pages && npm run dev:pages` | 8788 |

- `WEBDAV_PUBLIC_READ` defaults to `0`. Change it to `1` in the selected Wrangler config to enable public read. `TRASH_RETENTION_DAYS` defaults to `30` and `-1` disables automatic cleanup.
- For public sites and images, bind a separate domain to the same deployment and set `SITES_HOST=sites.example.com`. Use only the hostname. Never use the drive’s management domain. See [Sites](sites.md).
- [Version history](workspace.md) uses a separate private `HISTORY` bucket. [External storage](mounts.md) needs `MOUNTS_KEY`. Both are optional.

## Feature switches

Owner-only Settings (`#/settings`, account menu) persist five flags in R2 at `_$flaredrive$/config.json` (survive deploys; not set in `wrangler.toml`). Default: all **on**.

| Switch | Off means |
| --- | --- |
| WebDAV | Hide the WebDAV button/panel. Clients cannot mount `/webdav` (404). The web file manager still uses session (Basic) I/O. |
| MCP | `POST /mcp` → 404; hide MCP copy in the API panel. |
| API Key | Hide key management. Bearer / `X-Api-Key` Open API calls fail (401). Session APIs keep working. **MCP also becomes 404/unusable** because it authenticates with API keys. |
| Sites | Hide `#/sites`. Slug sites on `SITES_HOST` 404. Objects under `sites/` are not deleted. |
| Image host | Hide the image-host UI. `/i/*` on `SITES_HOST` 404. Stored images are not deleted. |

`SITES_HOST` empty still turns public hosting off at the infra level. The Sites / Image host switches are extra product toggles when that host is bound.

Toggle them in the UI:

1. Open `#/settings` from the account menu.
2. Flip any of the five switches. Stored files are not deleted when a switch is off.
3. MCP depends on API Key: if Key is off, `/mcp` is 404 even if MCP is on. Sites and image-host public URLs also need `SITES_HOST`.

After deploy, open `#/setup` (also linked from Settings) for a session-only checklist: R2 read/write, WebDAV PROPFIND, the five feature switches, `SITES_HOST`, and MCP `tools/list` (skipped until you create an API key). When every applicable item is green, the page offers a one-click Cursor `mcp.json` snippet (`url` + `Bearer <apiKey>` placeholder).

See also [webdav.md](./webdav.md), [sites.md](./sites.md), [API.md](./API.md).
