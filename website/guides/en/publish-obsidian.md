# A self-hosted alternative to Obsidian Publish for selected notes

Turn synced Markdown notes into a public site with navigation, backlinks and images while keeping the rest of your vault private.

## Separate public material

Davflare hosts the storage and the published pages. You edit notes in the Obsidian app. For a private vault, set up [WebDAV sync](../obsidian-remotely-save/).

For public reading, continue below. Publishing copies selected notes and their referenced images to a separate site.

Create a `Public` folder with two linked test notes and a shareable image.

In `Start.md` put `[[Map]]` and `![](cover.png)` on separate lines. In `Map.md` put `[[Start]]`. Keep `cover.png` beside both files.

Sync once. Compare timestamps and contents in the drive with your local copies. The drive can only show what has already uploaded.

## Configure a site domain

Bind a separate domain such as `notes.example.com` to the drive Worker. Set `SITES_HOST=notes.example.com`, redeploy and enable sites. Keep the drive login on its own distinct hostname.

## Review the publish list

Select the Markdown notes to publish, choose the documentation site option, enter a site slug and select a theme. Inspect every image and file in the preview. Unselected notes will have no pages, but a visible link label can still reveal a private title.

For this example, enter `field-notes`. Expand the list and expect exactly two notes and one image. Check the destination `https://notes.example.com/field-notes/` before publishing. Replace the example hostname with yours.

![Preview of the two notes, cover image and destination for field-notes](../../obsidian-publish-en.png)

## Check and update the site

Open the public URL in a private window. Follow the index to the first note, navigate to the second and inspect the backlinks and images. Sync updates the files in the drive. Publish again when you want those changes to appear on the site.

## Verify the publication boundary

Leave a sample note outside the selection. Change one sentence in a public note, sync and compare the drive copy with the public page. Republish and verify the new sentence appears while the excluded note stays out of the index.

## Why is a page or image missing?

Publishing a folder picks up Markdown files at that level only. Select the two files directly and check the spelling and case of `cover.png`. Sync the image to the same folder, reopen the preview and publish again when all three entries appear.

## Obsidian Publish, Quartz or Davflare?

[Obsidian Publish](https://obsidian.md/publish) lets you publish from the app with managed hosting. [Quartz](https://quartz.jzhao.xyz/) turns Markdown into a static site and suits a Git-based review process. Davflare fits a vault already on your drive when you want to select files in a browser and run a separate site domain.

Before choosing, try publishing two linked notes and replacing one image. Check the reader view after each update and decide who will maintain the domain, builds and backups.
