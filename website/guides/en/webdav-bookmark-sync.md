# Sync a bookmark library across Chrome and Edge with WebDAV

Keep saved pages, tags and notes in the same Davflare library on two computers. You can also use an existing compatible WebDAV account.

## Install the extension

Download `davflare-extension.zip` from [Releases](https://github.com/fanchenggang/Davflare/releases/latest) and extract it. Open `chrome://extensions/` in Chrome, enable Developer mode and choose **Load unpacked**. Select the folder containing `manifest.json`. Choose `davflare-bookmark-newtab.zip` if you want the library on every new tab.

## Choose a connection

- **Davflare instance**. Enter the drive origin, such as `https://drive.example.com`, and your WebDAV credentials.
- **Standalone WebDAV**. Enter the full HTTPS root supplied by your provider. The extension does not append `/webdav/`. The server must support Basic authentication, MKCOL, ETags and conditional writes.

Use the same account and bookmark folder on both devices. The default folder is `bookmarks`. Grant access to the selected host when prompted. Local mode keeps its data in one browser profile.

![Folders and tags in the Davflare bookmark library](../../bookmark-library.png)

## Verify sync

Press `Alt+Shift+S` on a public page and add a test tag. On the second computer, open the library and use `Alt+Shift+F` to find the title. Change its note and refresh the library on the first computer.

## Resolve offline edits

The extension syncs its own library. Back up and import existing Chrome bookmarks if needed. After an outage, check offline saves. If an edit conflicts, reload the remote version and compare it with your draft before saving again.

## Connect Edge to the same library

Open `edge://extensions/`, enable developer mode and load the unpacked folder. Save one link in Chrome, wait for upload, then open the extension in Edge. If the library is empty, compare the connection mode, host permission and folder before importing any backup. Check the extension library separately from the native favorites bar.
