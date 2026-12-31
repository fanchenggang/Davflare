# Deploy a cloud drive on Cloudflare Workers and R2

Connect a private R2 bucket to Davflare, configure sign-in and test file sharing and WebDAV with a sample file.

## Prepare a private bucket

Enable R2 in the [Cloudflare dashboard](https://dash.cloudflare.com/). Start with a dedicated empty bucket and keep public access disabled. Davflare checks passcodes and expiration dates on share links, so recipients never need direct bucket access. Storage and requests may incur charges.

[R2 cost calculator](../r2-storage-costs/)

## Connect GitHub and deploy

1. Select [Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare), connect GitHub and choose a Worker name.
2. Create or select the private bucket. Give the binding the exact name `BUCKET`. The bucket itself can have a different name.
3. Set `WEBDAV_USERNAME` and `WEBDAV_PASSWORD` as secrets. Generate a unique password. Both the web app and WebDAV use this administrator account.
4. Check the build command `npm run build` and deploy command `npm run deploy`. If the wizard skips secrets, add both under **Settings → Variables and Secrets** on the Worker and redeploy.

## Check uploads and sharing

Sign in on the assigned `workers.dev` address and open `/#/setup`. Check that storage reads, writes and WebDAV pass. Upload a harmless file, reload the drive and download it to check its contents.

![Folders, previews and search in the Davflare drive](../../drive-home.png)

Share a folder with a passcode and expiry date. Open the link in a private window to verify the recipient’s view, then revoke the test link.

## Diagnose a failed check

For sign-in problems, check the secrets in the deployed environment. For storage failures, check both binding and bucket names before writing data. Back up existing Pages deployments before following the [migration steps](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.md).

## Before adding real data

Upload a small text file, rename it, then download it and compare the text. Reopen the revoked share in a fresh private window. If it still opens, check which link you revoked. Review [R2 usage and limits](../r2-storage-costs/) before importing your library.
