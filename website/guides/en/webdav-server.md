# Configure rclone for WebDAV and verify file transfers

Enable WebDAV on Davflare and test a round trip with rclone. A Workers and R2 deployment needs no separate WebDAV machine.

## Check the endpoint

First [deploy Workers and R2](../deploy-cloudflare-workers/) if you need a drive. Enable WebDAV in Settings and copy the full address from the WebDAV panel. Keep the trailing slash in `https://drive.example.com/webdav/`. Use the username and password from deployment.

## Add a remote

Run `rclone config`, create a remote called `davflare` and choose `webdav` as the storage type. Choose `other` as the vendor. Enter the URL, username and password at the prompts. Save the configuration and keep the local config file private.

## Test a round trip

Start in an empty directory. Check the remote listing first to avoid overwriting an existing file. After uploading, inspect the file in the web drive.

```sh
rclone lsf davflare:
printf 'Davflare WebDAV test' > davflare-check.txt
rclone copyto davflare-check.txt davflare:davflare-check.txt
rclone cat davflare:davflare-check.txt
```

## Interpret errors

For `401`, check credentials. For `404`, check the WebDAV switch and path. A `413` means the request is too large. Use chunked uploads in the web app for files of 100 MB or more. For `507`, inspect the storage limit and pending uploads.

## Check the downloaded contents

In a POSIX shell, `rclone cat` should print `Davflare WebDAV test`. If the name appears but the text differs, check the remote path before writing again. The [client tests](https://github.com/fanchenggang/Davflare/blob/main/docs/webdav-clients.md) covered Chinese filenames and a 1 MiB binary with rclone 1.75.2 on a local instance. The desktop mount is a separate step.
