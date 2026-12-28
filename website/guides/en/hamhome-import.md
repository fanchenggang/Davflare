# Migrate HamHome bookmarks to Davflare

Import a JSON backup or read a HamHome sync folder. Verify folders, tags and merges while keeping the original data intact.

## Save both libraries

Export a HamHome bookmark JSON file and keep the original. If the destination already contains bookmarks, export its Davflare JSON too. Keep this format to preserve notes, tags and trash.

## Choose one import path

- **Backup file**. In the extension library, open **More → Import → Choose file** and select `hamhome_bookmarks_*.json`.
- **Same drive**. Choose the HamHome sync folder import. Verify that `HamHomeSync/bookmarks/` contains `meta.json` and `categories.json`. This import reads the source without writing back.

## Check the merge

Record the counts for added, merged, skipped and failed items. Inspect a nested folder, a bookmark with notes and a duplicate URL. Existing entries keep their title and folder while combining tags and distinct notes. Bulk imports skip URLs found only in trash.

## Explain different totals

URL matching ignores some tracking parameters and preserves `#` fragments. Merged entries can make the number of additions smaller than the backup count. This migration excludes workspaces, snapshots and tab rules. After checking the results, export the new library as JSON.
