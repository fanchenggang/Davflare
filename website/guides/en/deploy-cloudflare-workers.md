# Build a personal cloud drive with Cloudflare R2 and Workers

Use a private bucket for your files and Davflare for sign-in. Upload a test file, share it with a passcode, revoke access and recover it from the trash.

## Prepare a private bucket

Enable R2 in the [Cloudflare dashboard](https://dash.cloudflare.com/). Start with a dedicated empty bucket and keep public access disabled. Davflare checks passcodes and expiration dates on share links, so recipients never need direct bucket access. Storage and requests may incur charges.

[R2 cost calculator](../r2-storage-costs/) · [Compare R2 and S3 costs](../r2-vs-s3/)

## Connect GitHub and deploy

1. Select [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare), connect GitHub and choose a Worker name.
2. Create or select the private bucket. Give the binding the exact name `BUCKET`. The bucket itself can have a different name.
3. Set `WEBDAV_USERNAME` and `WEBDAV_PASSWORD` as secrets. Generate a unique password. Both the web app and WebDAV use this administrator account.
4. Check the build command `npm run build` and deploy command `npm run deploy`. If the wizard skips secrets, add both under **Settings → Variables and Secrets** on the Worker and redeploy.

## Check the connection

Sign in at your assigned `workers.dev` URL and open `/#/setup`. Verify that R2 reads and writes pass. If you plan to mount the drive, enable WebDAV and check its status here too.

![Folders, previews and search in the Davflare drive](../../drive-home.png)

## Organize your personal drive

Use the HTTPS address of your Worker to open the drive. The bucket stores objects, and Davflare handles sign-in, folders and sharing. Keep the R2 public URL disabled. Never send your administrator password to a recipient.

1. Make two folders, `Private` and `Exchange`. Save a local file called `test.txt` containing `Hello R2`. Upload it to `Exchange`, rename it to `check.txt`, refresh and verify that you can find and download it.
2. Put a second test file in `Private`. Share only `Exchange` with a one-day expiry and a passcode. In a private window try a wrong code, then the right one. You should see `check.txt` and nothing from `Private`.
3. Revoke the link and reopen it in a fresh private window. Verify that access has stopped. Revoking a link cannot remove copies someone already downloaded.

## Recover a file and connect your computer

Move `check.txt` to Trash. Restore it there, open `Exchange` and check that the downloaded file still says `Hello R2`. Keep a separate backup before a bulk import. Trash also uses storage.

For desktop access, enable WebDAV and copy the URL ending in `/webdav/`. [Mount it read-only first](../webdav-mount/) and check that the same folders appear. For a 401 or 404, [check the credentials and path](../webdav-errors/).

In Settings, set a storage limit below your budget to leave room for pending uploads. The limit cannot cap request or Workers fees. [Check monthly R2 usage](../r2-storage-costs/) before moving your library.

## Diagnose a failed check

For sign-in problems, check the secrets in the deployed environment. For storage failures, check both binding and bucket names before writing data. Back up existing Pages deployments before following the [migration steps](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.md).
