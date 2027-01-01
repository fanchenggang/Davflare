# Davflare

**English** · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

[Deploy](docs/deploy.md) · [Guides](https://davflare.com/guides/) · [Download the browser extension](https://github.com/fanchenggang/Davflare/releases/latest) · [❤️ Sponsor the author](https://davflare.com/sponsor/?lang=en)

**Manage files, bookmarks and knowledge in your own cloud.** Search files and links together with `Ctrl / ⌘ + K`. Sync notes over WebDAV and publish a selection as a knowledge base or photo album. Run Davflare on Cloudflare Workers and R2 or use Docker with S3-compatible storage.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare) · [Deploy with Cloudflare](https://davflare.com/guides/deploy-cloudflare-workers/)

[**Website**](https://davflare.com/) · [**Try the demo**](https://davflare.com/demo/) · [**Pages wizard**](docs/self-host.md#cloudflare-pages) · [**Docker**](docs/self-host.md#docker) · [**Obsidian & AI**](docs/workflows.md) · [**Adapters**](adapters/README.md)

Try it without an account · [Find R2 resources](https://davflare.com/demo/?view=files) · [Review a bookmark merge](https://davflare.com/demo/?view=bookmarks) · [View a shared album](https://davflare.com/demo/?view=share)

![Workspace with recent files, pinned folders, bookmarks and published sites](docs/screenshots/workspace-en.png)

Choose Workspace, Files or Bookmarks as your start page on this device. Direct folder links still open the requested folder.

If Davflare helps you find files or organize your library, give it a **Star** on GitHub. [Sponsors](https://davflare.com/sponsor/?lang=en) can use a commemorative badge and Dusk colors, opt into the wall and vote by email. All features stay free.

**Collections** bring photos, notes and bookmarks together on your own Davflare instance. Preview a selection and publish an independent snapshot or opt in to live updates. [Try the demo](https://davflare.com/demo/?view=collection) · [Setup and behavior](docs/collections.md)

**Corporate sponsorship** is available [through the maintainer](https://davflare.com/sponsor/?lang=en). With mutual approval, names and links appear on the official sponsor wall and in this README. Personal drives and shared pages stay ad-free.

<details><summary>Watch a file workflow</summary>

![Davflare sandbox, from upload and sharing to restoring a file](docs/screenshots/demo.gif)

</details>

| Start with | Account needed | Storage |
| --- | --- | --- |
| Interactive demo | None | Temporary browser memory |
| Independent WebDAV | Your WebDAV account | Your server |
| Cloudflare Workers / Pages | Cloudflare with R2 enabled | R2 |
| Docker | S3 provider with a dedicated bucket | S3-compatible storage |

<details><summary>Drive screenshot</summary>

![Davflare drive showing folders, file thumbnails and drive-wide search](docs/screenshots/drive-home.png)

</details>

**Practical guides**　[Deploy on R2](https://davflare.com/guides/deploy-cloudflare-workers/) · [Connect rclone](https://davflare.com/guides/webdav-server/) · [Sync Obsidian](https://davflare.com/guides/obsidian-remotely-save/) · [Chrome and Edge bookmarks](https://davflare.com/guides/webdav-bookmark-sync/) · [WebDAV errors](https://davflare.com/guides/webdav-errors/)

**Storage costs**　[R2 cost calculator](https://davflare.com/guides/r2-storage-costs/) · [Compare R2 and Amazon S3](https://davflare.com/guides/r2-vs-s3/)

## Drive

- **Manage files** — Drag in files and folders, upload large files in chunks, search by filename and filter by type, size or date. Preview images, audio, video, PDFs and text in the browser.
- **Share and collect** — Set expiry dates, access codes and download limits on share links. Recipients can browse nested folders or download a ZIP. Create a collection link to receive files from others.
- **Sync devices** — Mount the drive over [WebDAV](docs/webdav.md), sync an Obsidian vault with Remotely Save or [mount external storage read-only](docs/mounts-guide.md) to browse multiple sources in one place.
- **Back up and restore** — Recover deleted files from trash. Bind a separate `HISTORY` bucket to restore earlier versions of overwritten files. [Version history and scheduled backups](docs/workspace.md)
- **Host images and sites** — Paste a screenshot to get a Markdown image link. Publish a folder as a static site, photo album, download page or podcast feed. Configure `SITES_HOST` for public access. [Setup guide](docs/sites.md)

## Bookmark library and browser extension

Press `Alt+Shift+S` to save the current page or `Alt+Shift+F` to search bookmarks. Save links from the context menu, clip selected text or mark pages for later reading. Open the same library from your drive on desktop or mobile.

The drive and extension share four views, search, folders, tags, bulk actions, duplicate cleanup, trash and file import/export. Connect the extension to the same drive, account and bookmark directory (default `bookmarks`). Refresh the other client to see your changes. View preferences stay in the current browser. Reading and writing browser favorites, managing tabs and capturing new snapshots require extension permissions. You can view and download existing snapshots in the drive.

<p>
  <img src="docs/screenshots/bookmark-library.png" width="72%" alt="Bookmark library with folders, tags and saved pages">
  <img src="docs/screenshots/bookmark-extension.png" width="26%" alt="Browser extension for editing the folder, tags and notes on a bookmark">
</p>

- **Organize and search** — Use folders for projects and tags across folders. Search titles, URLs, tags and notes. Move bookmarks and edit tags in bulk with the extension or CLI.
- **Merge and recover** — Saving or importing the same page merges tags and notes. Library-wide deduplication keeps the oldest entry and moves other copies to trash. Permanent deletion requires confirmation. Matching ignores common tracking parameters and preserves URL fragments.
- **Import and export** — Import browser bookmarks in HTML, Davflare JSON or a HamHome backup. Export HTML for another browser or JSON to keep tags, notes and trashed items. [Migration guide](docs/bookmarks-portability.md)

<details>
<summary>Install the browser extension</summary>

1. Download and extract `davflare-extension.zip` from [GitHub Releases](https://github.com/fanchenggang/Davflare/releases/latest). Choose `davflare-bookmark-newtab.zip` instead if you want new tabs to open your bookmark library.
2. Open `chrome://extensions` in Chrome, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`.
3. Enter your Davflare instance URL or a standalone WebDAV root and your WebDAV credentials. Choose the same bookmark folder in the web app and the extension. Both default to `bookmarks`. Starting with 2.3.0, you can also select Local trial to keep bookmarks in this browser without a server.

The [extension guide](extension/README.md) also covers offline saves, library health checks and tab groups.

</details>

## AI use cases

**AI file management**　[Limit access to one folder](https://davflare.com/ai-drive/) · [Preview a rename with MCP or the CLI](https://davflare.com/guides/ai-file-organization/)

### Manage files and bookmarks with an assistant

Enable API Key and MCP in Settings, create a key and connect your assistant to `/mcp` on your instance. Try these requests once connected.

| Task | Example request |
| --- | --- |
| Organize files | Find PDFs with “invoice” in the filename. Show their paths and sizes, then wait for my approval before moving them to Finance/Invoices. |
| Share a project | Create a link to the Deliverables folder that expires in 24 hours and requires an access code. |
| Publish a site | Publish the `docs-site` folder on my drive as a static site and give me its URL. |
| Write Markdown | Upload this screenshot to the image host and return a Markdown image link. |
| Sort bookmarks | Group unfiled bookmarks by project and environment. Show me the proposed production, test and integration folders before moving and tagging anything. |

[Connect Claude, Cursor or another assistant](docs/agents.md) · [Install the Davflare agent skill](skills/davflare/) · [Sync skills, rules and MCP configurations](docs/agents.md#remote-tree)

### Find and organize pages in the extension

- **Semantic search** — When you forget an article’s title, try a query like “How do I sync notes between two computers?”
- **Folder suggestions** — Select bookmarks, review the model’s suggested folders and apply only the suggestions you approve.
- **Local summaries** — If your browser has a local summarization model available, generate a page summary and save it as a bookmark note.

The extension’s AI features are opt-in. Semantic search and folder suggestions require an OpenAI-compatible service. After confirmation, the extension sends bookmark titles and tags to that service. Semantic search also sends the query. [Model setup and data handling](extension/README.md)

## Quick start

1. Enable R2, click **Deploy to Cloudflare** above and connect GitHub.
2. Confirm the private R2 bucket bound as `BUCKET`. Set `WEBDAV_USERNAME` and a strong, unique `WEBDAV_PASSWORD`.
3. Sign in and visit `https://<your-host>/#/setup` to check the deployment. Keep WebDAV enabled for Davflare bookmark sync.

Workers is the default. Existing Pages deployments can stay on Pages or migrate with the same bucket. [CLI, Pages and migration guide](docs/deploy.md) · [Storage limits](docs/storage-limits.md)

The [optional D1 file index](docs/deploy.md#optional-d1-file-index) accelerates search, directory counts and storage analysis. R2-only drives need no changes. D1 works without a queue. If other apps write to the bucket, a Worker can [process queued R2 events or run scheduled checks](docs/worker-index-sync.md).

R2 alone supports [syncing favorites, tags and smart folders, and backing up marks](docs/workspace.md#sync-and-restore). [Folder-scoped WebDAV members](docs/deploy.md#optional-webdav-members) and activity logging are off by default.

## CLI and API

Sign in with the [Davflare CLI](cli/README.md) to preview a folder sync or upload a file. Scripts and MCP can use the same API key to manage files and bookmarks.

```bash
davflare ls
davflare sync push --dry-run ./reports reports
davflare cp ./report.pdf reports/report.pdf
davflare bm search "deployment" --tag "production"
```

[File API](docs/API.md) · [Bookmarks API](docs/API.md#bookmarks) · [Testing](TESTING.md)

[Contribute and explore the roadmap](CONTRIBUTING.md) · [Upgrade](docs/self-host.md#upgrade) · [☆ Star Davflare](https://github.com/fanchenggang/Davflare)

## Credits and license

Davflare started as a fork of [FlareDrive](https://github.com/longern/FlareDrive). [r2-webdav](https://github.com/abersheeran/r2-webdav) provided the WebDAV implementation, and [HamHome](https://github.com/bingoYB/ham_home) inspired the bookmark interface. Licensed under [MIT](LICENSE).
