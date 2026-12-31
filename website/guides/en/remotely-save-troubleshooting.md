# Remotely Save not syncing? Diagnose Obsidian WebDAV problems

Find the first failed step between the source vault, WebDAV and the second device. Pause automatic sync and back up both local copies before changing settings.

## Connection check fails

Use the [WebDAV test](../webdav-errors/) on the same endpoint. A 207 response with XML indicates a directory response. A 200 login page suggests a proxy or incorrect URL. For 401 check credentials, for 403 check access and WebDAV settings. Keep passwords out of logs.

## Connected but the vault is empty

Compare the [base directory](../obsidian-remotely-save/#step-2) on both devices. With encryption off, upload `probe.md` manually. Finding `Notes/Notes/probe.md` instead of `Notes/probe.md` suggests a repeated folder in the URL. Test the corrected path with a fresh vault before reconnecting the originals.

## Notes arrive without attachments

Check the filename and case in Markdown. If the file is missing remotely, inspect upload filters, size limits and 413 errors. If present, check download exclusions. A 507 response calls for a [storage check](../r2-storage-costs/#step-4). Retry with a tiny image.

## Both devices changed the same note

Keep both versions outside the sync folder. For example, compare `PC.md` and `Phone.md` side by side and merge edits into a third file. Check links and images, then sync the merged copy to an unused remote folder. Verify it from an empty vault before resuming. Keep the originals until you have checked every conflict.
