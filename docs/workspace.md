# Workspace and data protection

## File library

Use file details to save favorites, tags, folder colors and cover symbols. The star in the toolbar opens the library. Marks are stored by path, account and instance in this browser and persist after logout. Remove stale marks after moving or renaming files. Avoid storing sensitive paths or tags on shared devices.

Build or refresh the index to read metadata in pages of up to 500 objects. Only byte totals are returned for internal objects. The index lives in page memory. Refresh it after changes. Combine path or tag, type, size and UTC date filters. Review possible duplicates before moving anything to trash. Matching size and ETag are heuristics and may miss multipart uploads. The last scan per day is retained locally for up to 30 days. The cost estimate assumes standard storage for a single bucket. Free usage is shared across the account.

Directories with over 200 entries render the viewport and a few extra rows. WebDAV still returns the full directory listing. Global search in the file manager scans up to five pages per request, continues with a cursor and cancels obsolete queries.

## Sessions and audit logs

On HTTPS the web login defaults to a short session with a Secure, HttpOnly, SameSite=Strict cookie and a matching tab handle in sessionStorage. Sessions last up to 12 hours. Signing in again replaces the browser cookie, so other tabs may require a new login. Logout clears the local session and requests cookie removal. Changing the server password invalidates old signatures. To switch from a remembered login, log out and sign in again. Persistent login and the extension still save credentials on the device.

Set the runtime variable `AUDIT_LOG=1` and redeploy to log write events. Search Cloudflare logs for `davflare.write`. The application records route category, method, response status and time. It omits file paths, tokens and query strings. Retention depends on your deployment.

## Shares, collections and images

For files on another drive, see the [external storage user guide](mounts-guide.md). The share styling, renewal and download limits below apply to R2 shares only.

Customize share titles, logos and colors. Select expiring links to add seven days. Expired links restart from the current time. Counters are off by default. Enabling them adds R2 writes. A zero download limit allows unlimited requests. A positive limit disables preview and enables tracking. Download, raw and range requests each use a slot before streaming, including interrupted transfers. Retry after a 409 conflict. Collection links support a custom success message.

Image hosting defaults to original files. The web app can convert to WebP or AVIF and the extension supports WebP. Adjust longest edge, quality and watermark. Conversion keeps only the first frame and removes EXIF. Local inspection does not upload the file. Select gallery items to copy URLs, Markdown or HTML.

Reference review reads common text files up to 512 KiB from the bucket and looks for /i/ links. It incurs R2 reads and cannot check external links, dynamic paths or skipped files. Review candidates carefully. Archiving disables the public URL and keeps the file in the same bucket. It requires extra copy space and continues to use storage. Scan again to restore the original ID.

## Versions

1. Bind a **separate private R2 bucket** as `HISTORY` on your Worker or Pages project. Configure preview and production separately. Never reuse `BUCKET` or publish the archive.
2. Configure retention on the archive's `versions/` prefix, for example 30 days. Archive storage is billed separately and excluded from the main quota. Redeploy.
3. Upload and overwrite a test file, then use Version history in file details to restore it. Restoring archives the current content first and respects the main quota. An archive failure stops the overwrite.

Versions follow the original path and cover regular file overwrites through the Davflare storage accounting layer. Direct R2 writes, deletions, internal objects and directories are outside this feature. Renamed paths have separate histories. Archiving uses one R2 put and will fail above the single-write size limit. Without the binding no versions are created.

## Scheduled offsite backups

Install rclone on a trusted machine. Configure a read-only source and a private destination on distinct remotes pointing to separate locations. WebDAV copies visible files. An R2 source includes sensitive internal records. Keep credentials in the host's protected rclone configuration.

```sh
export DAVFLARE_SOURCE=drive:
export DAVFLARE_BACKUP=vault:davflare
./scripts/archive-backup.sh
```

The script copies to current, moves replaced files under UTC timestamps in history and retains files deleted at the source. Each run downloads content for one-way verification, which can incur read and transfer costs. For remotes without a shared checksum, the script copies any files with differing contents again and repeats verification. A failed final check returns a nonzero exit status. Test restoration to a temporary folder before scheduling. Monitor the job status. This cron example runs at 03:00 with a lock to prevent overlap.

```cron
0 3 * * * DAVFLARE_SOURCE=drive: DAVFLARE_BACKUP=vault:davflare flock -n /var/lock/davflare-backup /opt/Davflare/scripts/archive-backup.sh
```
