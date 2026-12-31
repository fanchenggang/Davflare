# Obsidian WebDAV sync with Remotely Save on desktop and mobile

Share a vault between a computer and a phone. Back up your notes first, then verify both directions with a test note and an image.

## Find your WebDAV address

Sync keeps a private copy on your drive. To share selected pages with readers, follow the [publishing guide](../publish-obsidian/).

Enable WebDAV in Davflare Settings. Open **More actions → WebDAV** and copy the server address and username from the Obsidian section. Use the password set in `WEBDAV_PASSWORD`. Start on the device with your complete vault.

![WebDAV address and account in the Davflare Obsidian panel](../../obsidian-sync-en.png)

## Configure Remotely Save

In Obsidian, open **Settings → Community plugins**, turn off restricted mode and install [Remotely Save](https://github.com/remotely-save/remotely-save). Enable it and enter the following settings.

| Option | Value |
| --- | --- |
| Remote service | Webdav |
| Server address | Replace `https://drive.example.com/webdav/` with your address |
| Authentication | Basic |
| Depth | Keep the default `1` |
| Remote base directory | Defaults to the vault name. For different vault names, set the same single folder name and confirm the change on both devices. |

Keep the server URL ending in `/webdav/`. Set the remote base directory to `FieldNotes` on both devices and confirm it.

Enter your username and password and run the connection check. Create `sync-test.md`, insert a small image and sync manually. Wait for completion before using the second device.

## Verify the second device

Create an empty vault with the same name. Install and configure the plugin as above. Sync and open the test note. Check the image, add a line and sync again. Return to the first device and sync to confirm the new line arrives.

After the first sync, look for `FieldNotes/sync-test.md` in the drive. Adding the folder to the URL as well can nest it twice.

## Connected but missing notes

Compare the actual remote directories on both devices. Confirm any directory override in the plugin. For a `413` response, check attachment sizes. Davflare WebDAV uploads must be under 100 MB per file. Skip oversized attachments in the plugin and back them up separately. Keep an independent backup because deletions can propagate.

[Troubleshoot WebDAV errors](../webdav-errors/)

## A note arrives without its image

Open the note in source mode and find the attachment path. Look for that exact filename in the web drive, including case. If absent, check size and exclusion filters on the sender. If present, check the receiving vault before running another sync.

## What if both devices already have notes?

Pause automatic sync and back up each vault separately. Test with an empty vault and an unused remote folder. Compare conflicting files side by side, merge the edits into one copy and verify it on both devices before turning automation back on.

## Move your vault once or keep syncing?

On the old device, finish editing and pause automatic sync on both devices. Back up the whole vault, including attachments and the hidden `.obsidian` folder. Keep this copy separate from the sync folder.

- **Move to a new device** — For a one-time move, copy the vault into a new folder on the destination. On desktop, choose **Open folder as vault**. On a phone, create an empty vault and transfer the files into it using the device’s file manager. You can stop here after verification.
- **Sync a phone and computer** — For ongoing sync, use the same WebDAV base folder and start with an empty destination vault. Let the first upload finish before downloading. Avoid running two sync services on the same folder.

Open the newest note, an older note, an embedded image and an internal link. For ongoing sync, make a test edit and check it on the original device. If files are missing, pause both clients, keep the partial copy and open your backup in a fresh folder before retrying.

[Compare sync methods](../obsidian-sync-options/) · [Windows and iPhone](../obsidian-windows-iphone/) · [Troubleshoot Remotely Save](../remotely-save-troubleshooting/)
