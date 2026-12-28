# Read-only external storage

[中文](mounts.zh-CN.md) · [User guide](mounts-guide.md) · [Deploy](deploy.md)

**R2-only installations need no changes.** Leave `MOUNTS_KEY` unset. The app hides external storage, skips its settings and listings and continues using the existing R2 routes. Existing shares and ZIP downloads keep working.

## Connect a drive

1. Generate 32 random bytes encoded as Base64, for example with `openssl rand -base64 32`. Store the value as a Worker or Pages secret named `MOUNTS_KEY`, keep a separate backup and redeploy. Use separate keys and buckets for preview and production.
2. Sign in to the web app as the owner. In Settings, choose **External storage → Add storage**. Enter a display name, the final HTTPS WebDAV endpoint (no credentials, query or redirect), a read-only Basic username and app password, and a root directory relative to the endpoint. For example, use `https://dav.example.org/webdav` and `/releases`. Use only a trusted, publicly reachable server. It must accept PROPFIND with Depth 0 and 1 and GET.
3. Test the connection, save and open External storage. You can add the same provider multiple times. The directory listing is paged in groups of 200. A WebDAV listing still fetches the upstream directory per page, with a 4 MiB response limit. Large directories may need splitting.
4. Select a file or folder to share it. Choose an optional access code and expiration. Use **Shares → External shares** to copy or revoke links. Guests can browse subfolders, preview supported media and text, and download individual files. Byte ranges depend on upstream support. External folders have no ZIP download.

**Links follow the path.** Replacements and newly added descendants are visible immediately on subsequent requests. Removing an item or changing its type makes its link unavailable. Recreating the original type at the same path can restore access. Disabling the mount suspends links. Changing its root, endpoint, credentials, binding or profile invalidates previous links. Removing a mount leaves the source untouched. Revoke links before reassigning an upstream account or Worker profile.

The owner UI only supports reads and share management. There is no write, sync, search, WebDAV re-export, API key, CLI or MCP access to mounted data. File bytes are proxied through the drive. The R2 bucket holds only mount metadata and grants under `_$flaredrive$/mounts.json` and `_$flaredrive$/mount-shares/`. Keep this prefix private. Mount names, paths and endpoints are metadata. WebDAV usernames and passwords are encrypted together with AES-GCM and never returned by the settings API.

For rotation, put the old key in `MOUNTS_PREVIOUS_KEY` and the new key in `MOUNTS_KEY`. Redeploy, save **each** WebDAV mount with both login fields blank, then remove the previous key and redeploy. Test the connections. Losing both keys requires entering credentials again. Removing the feature key disables external shares and management without deleting metadata.

## Service Binding adapters

Deploy a separate Worker with public routes disabled. Bind it to the drive Worker or Pages project using a name matching `MOUNT_WORKER_[A-Z0-9_]+`. Use the binding and a non-secret profile ID in Settings. Keep all provider credentials in the Worker. The [example](../examples/mount-worker/worker.js) uses profile `demo`, root `/` and static data.

Davflare sends GET requests over the binding. Query parameters are `profile` and `path` (root included, slash-separated, no leading slash). Reject unknown profiles and enforce the profile's root in the adapter. Return 404 for missing paths, 401/403 for denied access and 429 for rate limits. Never redirect.

| Endpoint | Response |
| --- | --- |
| `/v1/stat` | JSON entry with a single-segment `name`, boolean `isDir`, byte `size` or null, and `contentType`. Give the root a display name. |
| `/v1/list` | JSON `{ "items": [...], "nextCursor": "..." }` of direct children. Up to 200 entries and 4 MiB per page. Accept optional `cursor` and omit `nextCursor` at the end. |
| `/v1/content` | Stream bytes with 200. For optional Range and If-Range support send 206 with Content-Range, or 416 for unsatisfiable ranges. |

## Local integration test

Run `npm run test:mounts` at the repository root. It starts the sample adapter and drive Worker with disposable credentials, local R2 and a service binding, then checks browsing, sharing, downloads, isolation and revocation. Run `DAVFLARE_TARGET=pages npm run test:mounts` to exercise the Pages entry point. Default ports are 8875 and 8876.
