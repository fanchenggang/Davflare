# Mount WebDAV on Windows or macOS with rclone

Open your drive in Explorer or Finder. Start with a read-only mount so you can inspect files without changing them.

## Test the remote

[Configure rclone](../webdav-server/) and check `rclone lsf davflare:`. Resolve [connection errors](../webdav-errors/) before installing a filesystem driver.

## Windows and WinFsp

Install WinFsp following the [rclone mount guide](https://rclone.org/commands/rclone_mount/). Use an unused drive letter. Run this in the same user session as Explorer.

```powershell
rclone mount davflare: X: --read-only
```

## macOS and macFUSE

Use a mount-capable rclone build with macFUSE. In Terminal create a new empty directory. If it already exists, choose another name for both commands.

```sh
mkdir "$HOME/Davflare-test" &&
  rclone mount davflare: "$HOME/Davflare-test" --read-only
```

## Verify and disconnect

Keep the terminal open. Compare a small file in Explorer or Finder with the web copy. Close open files and press Ctrl+C in the terminal. The mount should disappear while the remote file stays available.
