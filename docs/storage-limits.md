# Storage limits

Open **Settings → Storage capacity** to see stored bytes and upload reservations, set a maximum capacity in decimal GB (1 GB = 1,000,000,000 bytes), or leave the limit blank for unlimited storage. At 90% usage the card shows a warning. Refresh updates the counters; Recount scans existing objects again.

The limit is enforced on the server for writes through Davflare: WebDAV and the web file manager, Open API/CLI, MCP, image uploads, collection links, copies, backups and site publishing. A write that would increase usage beyond the limit fails with HTTP 507 (MCP reports a tool error). Reads, permanent deletion and shrinking overwrites remain available. Lowering the limit below current usage does not delete files.

Accounting includes stored file bodies, trash, thumbnails, image-host objects, site copies and internal metadata. The accounting record itself (`_$flaredrive$/storage.json`) and R2 object metadata are excluded. Copying or moving through a copy-then-delete operation needs room for the temporary copy; moving a file to trash does not free capacity. Empty trash to reclaim space.

Multipart parts reserve space as they arrive, including uploads resumed through another request. Replacing a part adjusts its reservation, completion transfers the reservation to stored bytes, and cancellation releases it. The settings card can cancel incomplete uploads and recount, after confirmation. Stop upload clients before using this action.

## Deployment and recovery

- No additional bindings or database are required. The first accounted operation initializes the ledger by scanning the bucket. Deploy all writers using the same bucket together, with uploads paused; cancel pre-upgrade multipart uploads before switching versions. Parts created outside this accounting system cannot be finalized through it and must be restarted.
- Conditional R2 writes serialize capacity reservations across requests. Conflicts and R2 throttling retry with backoff; sustained contention returns 503. This adds R2 reads and writes, including when the configured capacity is unlimited. It is intended for personal-drive traffic, not a high-throughput object gateway.
- An uncertain storage failure keeps its reservation. Once no writes are active, **Cancel incomplete uploads and recount** aborts tracked multipart uploads, rescans stored files and clears failed reservations. It does not delete completed files.
- If the worker terminates during initialization, recount or a write, the ledger can remain locked. Do not automatically expire reservations: the original write may still be running. For operator recovery, stop **all** writers and wait for requests to terminate, abort remaining multipart uploads in R2, back up the ledger and its configured limit, then remove only `_$flaredrive$/storage.json` in the R2 dashboard. Keep writers stopped while opening Settings to initialize a fresh ledger and restore the limit. Resume clients afterward.
- Writes made directly through R2/S3 or another deployment bypass this limit. Stop external writers and recount afterward; do not share the bucket with untracked writers if you need enforcement. R2 lifecycle deletion may leave a conservative overcount until recount.

This is a Davflare capacity limit, **not a billing cap**. R2 storage billing uses GB-month, its free allowance is not a per-app allocation, and operation charges are separate. Other buckets, direct R2 writes and other Cloudflare services can still incur charges. See [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/).

## Local verification

Run `npm run build`, then start `wrangler pages dev build --port 8799 --binding WEBDAV_USERNAME=admin --binding WEBDAV_PASSWORD=davflare-local-test --binding SITES_HOST=sites.local.test --persist-to .wrangler/quota-test`.

In a second terminal run `node scripts/storage-share-e2e.mjs`. It uses only a loopback URL, creates uniquely named fixtures, verifies real R2 uploads and folder sharing, removes its fixtures and restores the prior capacity limit. Use a dedicated local bucket: recovery deliberately cancels its incomplete uploads. `BASE`, `WEBDAV_USER` and `WEBDAV_PASS` can override the defaults.
