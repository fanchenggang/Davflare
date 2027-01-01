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

## Optional D1 file index

R2-only drives require no changes or data migration. To accelerate drive-wide search, direct child counts and storage analysis in the file library, use a dedicated empty D1 database for each drive.

1. Create a D1 database in Cloudflare and add a D1 binding named `FILE_INDEX` to the Worker or Pages project. Keep production and preview buckets and databases separate.
2. For Wrangler deployments, uncomment the `[[d1_databases]]` example in the root or Pages Wrangler configuration, fill in the database name and ID, and redeploy. Keep the existing `BUCKET` binding.
3. Open **Settings → Storage capacity**. Davflare creates the schema automatically and processes batches while this view is open. Progress persists between visits. Storage requests, searches, directory counts and catalog reads also advance the build. No manual SQL or scheduled trigger is required.

**Data and consistency**　R2 retains file contents, quota accounting and the bookmark library. Protect D1 as private data. It stores searchable metadata, including paths, and keeps internal object keys and sizes for accounting. Davflare updates the index on writes, moves, deletes and multipart completion. Select **Rebuild index** after an independent database restore or after direct changes to R2 without external sync. Recount quota usage separately after external writes.

**Availability and costs**　Search and analysis fall back to R2 during a rebuild or D1 failure. Removing the binding restores R2-only operation and leaves the database in your account. Builds incur R2 list requests and D1 reads and writes. Exact names use a regular index. Path substrings of three or more characters use FTS5. Shorter queries may scan many rows. Large imports or rebuilds can exhaust daily allowances. See [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

Owners can inspect `fileIndex.phase` and `fileIndex.scanned` with `GET /api/storage`. Possible phases are `clearing`, `building`, `busy`, `ready` and `unavailable`. The counter tracks objects scanned in the current build. Send `{"action":"rebuildIndex"}` once to `PATCH /api/storage`, then use GET to continue. Retry later if a concurrent write causes HTTP 409.

**Multiple domains**　Set the optional text variable `FILE_INDEX_HOST=drive.example.com` to enable indexed queries and rebuild controls on one hostname. Omit it to use the index on all aliases. Other domains continue reading from R2. Writes through this deployment maintain the shared index on all aliases.

**Optional external sync**　D1 works without a queue. If other tools write directly to R2, one Worker can consume R2 events through Cloudflare Queues, compare metadata on a schedule, or do both. Existing Pages projects can continue serving the drive without a queue binding or migration. [Setup and rollback](worker-index-sync.md)

## Optional WebDAV members

Enable WebDAV, set `WEBDAV_PUBLIC_READ=0` and create the shared folders first. Save the following JSON array as an encrypted Worker or Pages secret named `WEBDAV_MEMBERS`, replace both passwords and redeploy. Keep credentials out of source control. Omitting the secret preserves single-owner access. Public read mode disables member rules and keeps files publicly readable.

```json
[{"username":"guest","password":"<unique-strong-password>","role":"reader","root":"team"},{"username":"writer","password":"<another-strong-password>","role":"editor","root":"team/docs"}]
```

Use up to 100 unique usernames distinct from the owner. Connect clients directly to their assigned folder, such as `/webdav/team/`. Roots are relative to the primary bucket with no leading or trailing slash. A reader can use GET, HEAD and PROPFIND. An editor can also create or overwrite files with PUT and create subfolders with MKCOL. Members cannot delete, move, copy, lock, use multipart uploads or access management APIs. Clients relying on temporary renames or locks may fail to save. Member accounts do not have separate web workspaces. Remove a member and redeploy to revoke access.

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
