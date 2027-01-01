# Optional R2 index sync

[简体中文](worker-index-sync.zh-CN.md)

| What writes to your drive? | Setup |
| --- | --- |
| Only Davflare, with or without multiple domains | Keep the default Worker or Pages project. R2 alone works. For faster search, add the [D1 index](deploy.md#optional-d1-file-index). No queue or schedule is required. |
| An occasional direct import to R2 | Rebuild the D1 index after importing. |
| Another tool regularly changes R2 objects | Use one Worker for this bucket. Choose queued notifications for prompt updates, scheduled checks for missed changes, or both. |

R2 remains authoritative. The optional Worker compares metadata and updates D1. It never changes file contents, releases reservations or recalculates the quota ledger. Recount storage separately after external writes. Keep object paths, the database and the queue private. Requests and background processing can incur charges.

## Prepare the Worker

1. Bind the same private R2 bucket as `BUCKET` and the dedicated D1 database as `FILE_INDEX` on deployments that share an index. Keep preview resources separate. Open **Settings → Storage capacity** on the drive and wait for `ready`. A Davflare writer without D1 can invalidate the index. Subsequent indexed reads advance the rebuild.
2. Copy the root `wrangler.toml` to a private config alongside it. Choose a unique Worker name for a separate deployment. Retain the assets, authentication secrets and existing access controls. Set the top-level `main = "worker/indexed.ts"`. Leave the Pages configuration and default template unchanged. A background-only Worker needs no routes. Set `workers_dev = false` and `preview_urls = false` at the top level to disable public endpoints.
3. Merge the following settings into that private config. Use the actual bucket name, not the binding name. Add the variables to the existing `[vars]` table. For scheduled checks only, omit `[[queues.consumers]]`. For notifications only, omit `FILE_INDEX_SYNC_CRON` and the corresponding trigger. Keep any existing action schedules on different cron expressions.

```toml
[vars]
WEBDAV_PUBLIC_READ = "0"
FILE_INDEX_SYNC_BUCKET = "my-private-bucket"
FILE_INDEX_SYNC_CRON = "*/5 * * * *"

[[queues.consumers]]
queue = "my-private-index"
max_batch_size = 20
max_batch_timeout = 3
max_retries = 5
max_concurrency = 1

[triggers]
crons = ["*/5 * * * *"]
```

If this Worker also serves HTTP, check its domains before routing traffic. On this dedicated entry point, setting `FILE_INDEX_HOST` restricts HTTP to that drive host and the optional separate `SITES_HOST`. Other hosts get 404. The [standard entry points](deploy.md#optional-d1-file-index) use this setting only to scope indexed queries and rebuilds.

## Enable and verify

1. For notifications, create the private queue before deploying. Run `npm ci` and `npm run build`, then deploy with `npx wrangler deploy --config <private-config>`. Check the listed bindings first with `--dry-run`.
2. In the R2 bucket's event notifications, send **object creation** and **object deletion** to this queue. Preserve existing rules. Skip this step for scheduled checks alone.
3. Create a uniquely named test object directly in R2. Find it in the drive, overwrite it with a different size, then delete it and confirm it disappears from search. Allow time for delivery or a complete scan. Keep the former deployment available until checks pass.

The consumer reads current R2 metadata even for delayed deletes. Scheduled runs compare up to 150 keys per side and continue from a saved cursor. R2 can list a parent folder marker on a later page than its children. Before removing an index entry missing from the current page, the Worker checks the object with R2 HEAD. It checks up to 20 candidates per run and leaves the rest for subsequent runs. A full pass can take many intervals. A busy or rebuilding index defers synchronization. If notifications exhaust their retries, run a scheduled pass or rebuild the index. Rebuild after restoring D1 independently.

## Roll back

Remove only the new notification rule, drain the queue, then remove its consumer and the sync trigger. Keep other scheduled jobs. Restore the original entry point or route. D1 can remain enabled without either background feature. To return to R2 alone, remove the D1 binding. No data migration is needed.
