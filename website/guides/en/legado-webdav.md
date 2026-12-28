# Back up and restore Legado with WebDAV on Android

Verify a backup from the reading app without replacing your everyday bookshelf.

## Keep a local copy

First export an independent local backup. In Legado’s WebDAV settings use the full `https://drive.example.com/webdav/` address and deployment credentials. Use a separate test library.

## Find the backup

Add a recognizable test entry. Run a manual backup and compare the time and file size in the web drive. Stop if the file is missing or empty.

## Test a restore

On a spare device or empty test profile select the matching backup, restore and check the entry. An earlier [device test](https://github.com/fanchenggang/Davflare/pull/175) required DAV XML with the `d:` prefix. If the list is blank, check the server version and [connection response](../webdav-errors/).
