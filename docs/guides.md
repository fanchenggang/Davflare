# Davflare How-to guides

[English](guides.md) · [中文](guides.zh-CN.md) · [README](../README.md)

## Organize bookmarks by project and environment

1. Press `Alt+Shift+S` in the [browser extension](../extension/README.md). Save the page under `Example/Test`, add the tags `Example` and `Test`, and describe the page in a note.
2. Open **Bookmarks** on your phone or computer and search for `Example Test`. If the new bookmark is missing, check that both clients use the same instance URL and library folder.
3. To organize several bookmarks, select them in the extension and apply a folder and tags. Or sign in to the [CLI](../cli/README.md#书签库) and look up the IDs before editing.

```bash
davflare bm list --folder ""
davflare bm search "Example"
davflare bm move "$id1" "$id2" --folder "Example/Test"
davflare bm tag "$id1" "$id2" --tags "Example,Test"
davflare bm list --folder "Example/Test" --tag "Test"
```

Replace `$id1` and `$id2` with IDs from the results. Before merging duplicates, inspect the groups with `davflare bm duplicates` and export a [JSON backup](bookmarks-portability.md).

## Free Obsidian sync in 10 minutes

Sync an Obsidian vault to Davflare's WebDAV (`/webdav`) with the community plugin [Remotely Save](https://github.com/remotely-save/remotely-save). Every device shares one copy, no extra server.

1. Deploy Davflare (see the [deployment guide](deploy.md)) and keep the WebDAV switch on in `#/settings` (on by default).
2. Open the drive → **WebDAV** in the top bar → **Obsidian sync** card, then click "Copy server address" (looks like `https://<your-domain>/webdav/`) and "Copy username". The password is `WEBDAV_PASSWORD` (your web sign-in password); the card never shows it.
3. Obsidian → Settings → Community plugins. In a new vault, first click **Exit Restricted mode** (turns on community plugins); only then does **Browse** appear. Browse, install and enable **Remotely Save**.
4. In Remotely Save settings:
   - Choose A Remote Service: **Webdav**
   - Server Address / Username / Password: from step 2
   - Auth Type: **basic**
   - Depth Header Sent To Servers: keep the default **only supports depth='1'**
   - Remote Base Directory: leave empty (defaults to the vault name, created at the WebDAV root); if your devices use different vault names, set the same single-level name on all of them (no `/`), then click **Confirm** next to the field and **Confirm To Change** in the dialog that follows — the change is not saved otherwise
5. Click "Check Connectivity" → "Check" and wait for the success notice.
6. Click the Remotely Save icon in the left ribbon to sync once. Before the first sync the plugin shows "**HUGE updates on the sync algorithm**": tick both checkboxes and click **Agree** (**Do Not Agree** disables the plugin).
7. Second device: create an **empty vault with the same name** first, configure it with steps 3–5, then sync once to pull down the same content.

Tested (local `wrangler pages dev` plus the same `webdav` client the plugin uses, replaying Remotely Save 0.5.25's request sequence as two devices syncing both ways): Chinese file names, spaces, special characters such as `+ & ' % #`, nested folders, empty folders, PNG / PDF attachments, 5MB / 12MB files, deletes, file renames, folder renames, and both depth='1' and depth='infinity' listing.

Limits: each file must be under 100MB (Cloudflare's request body limit). Requests over 100MB are stopped by Cloudflare with its generic 413 page, so set Remotely Save's **Skip Large Files** threshold below 100MB. Remotely Save syncs a rename as "delete old file + upload new file".

## Connect Claude / Cursor MCP in 2 minutes

Point Cursor or Claude Desktop at the same-origin `POST /mcp` with an API key.

1. Deploy Davflare, open `#/settings`, leave **API Key** and **MCP** on, create a key.
2. On the **Connect Claude / Cursor MCP** card, copy or download:
   - **Cursor** → `mcp.json` (`url` + `Authorization: Bearer ${env:DAVFLARE_API_KEY}`)
   - **Claude Desktop** → `claude_desktop_config.json` (`mcp-remote` bridge; set `DAVFLARE_API_KEY` in the environment before launch)
3. Restart the client and ask it to call `tools/list`.

Details and samples: [docs/agents.md#2-minutes-connect-davflare-to-an-ai-assistant](agents.md#2-minutes-connect-davflare-to-an-ai-assistant) · [`agents/examples/mcp-export/`](../agents/examples/mcp-export/).

## Free R2 AI workspace in 2 minutes (official skill)

Point Cursor / Claude / Codex at your Davflare drive so the agent can store files, create share links, and `publish_site` to `sites/{slug}/` — same-origin `/mcp` + Open API.

1. Deploy Davflare; `#/settings` → leave **API Key** + **MCP** on; create a key.
2. Wire the client: Settings → **Connect Claude / Cursor MCP** (or [`agents/examples/mcp-export/`](../agents/examples/mcp-export/)). Set `DAVFLARE_API_KEY` — never paste a raw `fd_…` into files.
3. Install the skill:
   ```bash
   npx skills add fanchenggang/Davflare --skill davflare -g -a cursor
   ```
   Or Settings → **Agents skill (official)** → Copy / Download `SKILL.md` into `~/.cursor/skills/davflare/`.
4. Ask the agent to `tools/list`, then try `list` / `publish_site` (see [`agents/examples/hello-site/`](../agents/examples/hello-site/)).

**Agents skill** teaches the agent how to use Davflare; **Connect Claude / Cursor MCP** only exports `mcp.json`. Details: [docs/agents.md#official-skill](agents.md#official-skill) · [`agents/examples/davflare-skill/`](../agents/examples/davflare-skill/) · [`skills/davflare/`](../skills/davflare/).

## 10-minute self-hosted Pastebin (Quick paste)

In the web UI, open **Quick paste** from the toolbar (or the mobile Create menu): paste text → pick expiry and an optional extract code → get a share link. Davflare writes a `.txt` in the current folder and reuses `POST /api/shares`.

The landing page shows a monospace preview with one-click copy, plus `.txt` download. Extract codes work like any other share. Handy for code snippets, logs, or notes.

From scripts: `PUT /webdav/.../note.txt` then `POST /api/shares`; `Content-Type: text/plain` shares get the paste landing automatically.

## Free R2 backup in 10 minutes (scheduled sync)

Use the [Davflare CLI](../cli/README.md) to schedule backups with `sync`.

1. `npm i -g davflare-cli` then `davflare login --server https://<your-host>` (or set secrets `DAVFLARE_SERVER` / `DAVFLARE_KEY` in CI).
2. Open `#/settings` → **Scheduled backup** → copy a **push** or **pull** crontab line (keys stay in `~/.config/davflare`, never in the line).
3. `crontab -e` and paste; or copy [`agents/examples/backup-cron/github-actions-backup.yml`](../agents/examples/backup-cron/github-actions-backup.yml) into your repo workflows.

Samples: [`agents/examples/backup-cron/`](../agents/examples/backup-cron/). Sync semantics: [cli/README.md](../cli/README.md).

## Software download page in 10 minutes (“Releases on R2”)

Select a folder of installers / zips → **Publish as download page**. Davflare copies files into `sites/{slug}/`, writes a page with **filename, size, SHA-256**, and optionally renders a sibling `README.md` as release notes. Copy `https://<SITES_HOST>/{slug}/`.

1. Deploy with `SITES_HOST`, leave **Sites** on.
2. In the file manager, open a folder of `.zip` / `.exe` / `.dmg` / … (or select the folder) → **Publish as download page**.
3. Copy `https://<SITES_HOST>/{slug}/` and share it.

Sample: [`agents/examples/folder-downloads/`](../agents/examples/folder-downloads/).

## PDF library / ebook bookshelf in 10 minutes

Select a folder of PDFs (optional EPUBs) → **Publish as PDF library**. Davflare copies files into `sites/{slug}/`, builds a bookshelf page with **filename, size, open-in-browser / download**; existing thumbnails become covers. Copy `https://<SITES_HOST>/{slug}/`.

1. Deploy with `SITES_HOST` and keep **Sites** enabled.
2. In the file manager, open a folder of `.pdf` / `.epub` (or select the folder) → **Publish as PDF library**.
3. Copy `https://<SITES_HOST>/{slug}/` and share it.

Sample: [`agents/examples/folder-bookshelf/`](../agents/examples/folder-bookshelf/).

## Podcast RSS in 10 minutes

Select a folder of audio/video files → **Publish as podcast / RSS**. Davflare copies media into `sites/{slug}/`, writes **RSS 2.0** `feed.xml` (enclosures on `SITES_HOST`), and a simple list player page.

1. Deploy with `SITES_HOST`, leave **Sites** on.
2. In the file manager, open a folder of `.mp3` / `.m4a` / `.mp4` / … (or select the folder) → **Publish as podcast / RSS**.
3. Copy `https://<SITES_HOST>/{slug}/feed.xml` into Apple Podcasts / AntennaPod / Overcast / …

Sample: [`agents/examples/podcast-rss/`](../agents/examples/podcast-rss/).

## Phone upload in 30 seconds (iOS Shortcuts / Android)

From the Share Sheet, drop a photo or file into free R2. Open `#/settings` → **Phone upload (iOS Shortcuts / Android)**: copy the filled-in upload URL / auth headers, build one iOS Shortcut (or paste curl into Android HTTP Shortcuts). Reuses existing `POST /api/upload` (drive folder) and `POST /api/images` (public CDN).

Sample: [`agents/examples/mobile-upload/`](../agents/examples/mobile-upload/).

## Paste a screenshot, get a CDN link in two seconds

In the **file manager**, **`#/images`**, or **`#/settings`** (Image host clients card), press **Ctrl/Cmd+V** with a screenshot on the clipboard. Davflare uploads via existing `POST /api/images` and offers a button to copy `https://<SITES_HOST>/i/{id}`. In the file manager the same paste also queues the file into the current folder.

Text Quick paste stays on the toolbar button (clipboard text → share). Image paste never opens the text Paste dialog.

Sample notes: [`agents/examples/paste-image-host/`](../agents/examples/paste-image-host/).

## Markdown image host in 10 minutes

Upload images to your R2 bucket from PicGo, ShareX or Typora. The resulting image links are public.

1. Deploy with `SITES_HOST`, leave **API Key** and **Image host** on, create a key (`fd_…`).
2. Open `#/settings` → **Image host clients**:
   - **ShareX** — download `.sxcu`, replace `YOUR_API_KEY`, import.
   - **Typora** — copy the one-line Custom Command curl (replace the key; `$1` is the file).
   - **PicGo / PicList** — install [`picgo-plugin-davflare`](../picgo-plugin-davflare/) (local folder, or `picgo install picgo-plugin-davflare` after the owner publishes to npm).
3. Upload a test image (or **Ctrl/Cmd+V** a screenshot in the file manager / `#/images` / Settings); public URL is `https://<SITES_HOST>/i/{id}`.

Details: [docs/sites.md#markdown-image-host-in-10-minutes](sites.md#markdown-image-host-in-10-minutes) · [`agents/examples/image-host-export/`](../agents/examples/image-host-export/) · [`picgo-plugin-davflare/`](../picgo-plugin-davflare/).
