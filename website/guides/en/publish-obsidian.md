# A self-hosted alternative to Obsidian Publish for selected notes

Turn synced Markdown notes into a public site with navigation, backlinks and images while keeping the rest of your vault private.

## Separate public material

Create a `Public` folder with two linked test notes and a shareable image. Sync once. Compare timestamps and contents in the drive with your local copies. The drive can only show what has already uploaded.

## Configure a site domain

Bind a separate domain such as `notes.example.com` to the drive Worker. Set `SITES_HOST=notes.example.com`, redeploy and enable sites. Keep the drive login on its own distinct hostname.

## Review the publish list

Select the Markdown notes to publish, choose the documentation site option, enter a site slug and select a theme. Inspect every image and file in the preview. Unselected notes will have no pages, but a visible link label can still reveal a private title.

## Check and update the site

Open the public URL in a private window. Follow the index to the first note, navigate to the second and inspect the backlinks and images. Sync updates the files in the drive. Publish again when you want those changes to appear on the site.

## Verify the publication boundary

Leave a sample note outside the selection. Change one sentence in a public note, sync and compare the drive copy with the public page. Republish and verify the new sentence appears while the excluded note stays out of the index.
