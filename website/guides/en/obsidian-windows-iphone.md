# Sync Obsidian between Windows and iPhone over WebDAV

Start with your complete Windows vault. Use Remotely Save to check a note, an attachment and a return edit on iPhone before enabling automatic sync.

## Prepare two local vaults

Back up both devices separately. If both have edits, [merge them first](../remotely-save-troubleshooting/#step-4). On Windows use a local folder outside OneDrive. On iPhone create an empty Obsidian vault with **Store in iCloud** off. Keep [one sync service](https://obsidian.md/help/sync-notes) per folder.

## Upload from Windows first

Install [Remotely Save](../obsidian-remotely-save/#step-2) on both devices. On Windows select WebDAV and enter your HTTPS endpoint ending in `/webdav/`. Set the remote base directory to a new folder such as `TripTest`. Keep that name out of the URL.

Create `Check.md` with the text `PC-1` and attach `map.png`. Sync manually. With plugin encryption off, look for `TripTest/Check.md` in the drive. With encryption enabled, check the sync log and use the same encryption settings on both devices.

## Verify the return trip

On iPhone enter the same account, URL and base directory. Keep Obsidian open until the manual sync finishes. Open the map, append `Phone-2` to the note and sync again. Sync Windows and verify both lines before editing.

If the vault stays empty, stop and [check the remote path](../remotely-save-troubleshooting/). If the complete copy was on iPhone, reverse the upload and download order.
