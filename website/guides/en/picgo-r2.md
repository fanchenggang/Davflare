# Host Markdown images on Cloudflare R2 with PicGo

Upload screenshots to your own Davflare drive and insert the resulting public image links in a blog or a note.

## Bind an image domain

Add a second custom domain such as `images.example.com` to the drive Worker. Set `SITES_HOST` to that hostname without a scheme or path, then redeploy. Keep the drive on `drive.example.com`. Reusing the drive host can break access to the app.

## Test a browser upload

Enable image hosting in Settings. Paste a screenshot suitable for publication and copy the Markdown. Open its image URL in a private window. Anyone with the link can view the image, so redact private details before uploading.

## Configure PicGo

1. Enable API keys and create a dedicated key for PicGo.
2. Download and extract the [Davflare source](https://github.com/fanchenggang/Davflare). In PicGo plugin settings, import a local plugin and select the `picgo-plugin-davflare` folder.
3. Set Site URL to the drive origin `https://drive.example.com`, enter the key and select Davflare as the current uploader.

## Diagnose broken links

Uploads go to `/api/images` on the drive. Public URLs look like `https://images.example.com/i/{id}`. For upload errors, check the key and image hosting switch. For a public 404, verify that the image domain reaches the same Worker and matches `SITES_HOST`.

## Check a Markdown preview

Paste the returned image link into a new note and preview it on a second device. A local file path works only on the sender. If the URL works privately but the preview fails, check the editor’s remote image policy.
