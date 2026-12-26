# Davflare

**English** · [中文](README.zh-CN.md)　|　[Deploy](docs/deploy.md) · [Download the extension](https://github.com/fanchenggang/Davflare/releases) · [How-to guides](docs/guides.md)

Davflare is a personal drive and bookmark library built on **Cloudflare Pages and R2**. Save a page from your browser, organize bookmarks on your phone or desktop, and keep files and bookmarks in your own R2 bucket.

<p>
  <img src="docs/screenshots/bookmark-library.png" width="72%" alt="Bookmark library with folders, tags and saved pages">
  <img src="docs/screenshots/bookmark-extension.png" width="26%" alt="Browser extension for editing the folder, tags and notes on a bookmark">
</p>

## Bookmark library

Open **Bookmarks** from the web sidebar or mobile navigation. Use folders for projects and tags to find related pages across folders. For example, file a deployment guide under “Developer docs” and tag it “production” to find it alongside production dashboards.

- **Organize** — Search titles, URLs, tags and notes. Use the extension or CLI to move bookmarks and edit tags in bulk.
- **Merge duplicates** — Saving or importing the same page merges tags and notes. Library-wide deduplication keeps the oldest entry and moves the other copies to trash. Matching ignores common tracking parameters and preserves URL fragments.
- **Migrate** — Import browser bookmarks in HTML, Davflare JSON or a HamHome backup. Export HTML for another browser or JSON to keep tags, notes and trashed items. [Formats and migration](docs/bookmarks-portability.md)

## Browser extension

Press `Alt+Shift+S` to save the current page or `Alt+Shift+F` to search bookmarks. Right-click a link to save it, clip selected text, or mark a page for later reading.

1. Download and extract `davflare-extension.zip` from [GitHub Releases](https://github.com/fanchenggang/Davflare/releases).
2. Open `chrome://extensions` in Chrome, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`.
3. Enter your Davflare instance URL and WebDAV credentials. Choose the same bookmark folder in the web app and the extension. Both default to `bookmarks`.

The [extension guide](extension/README.md) covers offline saves, library health checks, tab groups and the optional new tab page.

## Drive

Drag in files and folders, preview images, videos and PDFs, and share links with an expiry date and access code. Mount the drive over WebDAV, sync an Obsidian vault or publish a folder as a static site.

[Drive screenshot](docs/screenshots/grid-light.png) · [Files and backups](docs/workspace.md) · [WebDAV](docs/webdav.md) · [External storage](docs/mounts-guide.md) · [Sites and images](docs/sites.md)

## Quick start

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create), choose **Pages → Connect to Git** and select this repository or your fork.
2. Set the framework preset to **None**, the build command to `npm run build` and the output directory to `build`.
3. Bind an R2 bucket as `BUCKET`, set `WEBDAV_USERNAME` and `WEBDAV_PASSWORD`, then redeploy. Keep WebDAV enabled for the web bookmark library and extension.

For a command-line deployment, run `npx wrangler pages deploy build` after building. [Deployment guide](docs/deploy.md) · [Storage limits](docs/storage-limits.md)

## CLI, MCP and API

Once your deployment includes the bookmarks endpoint, your existing API key works for both files and bookmarks. After signing in with the [Davflare CLI](cli/README.md), search by tag, review duplicates and export a backup.

```bash
davflare bm search "deployment" --tag "production"
davflare bm duplicates
davflare bm export --format json -o bookmarks-backup.json
```

AI assistants can use the `bookmarks` tool at `/mcp`. Scripts can call `POST /api/bookmarks` to manage the same library. Deleting bookmarks and removing duplicates moves them to trash. Permanent deletion requires explicit confirmation.

[API reference](docs/API.md#bookmarks) · [Connect an AI assistant](docs/agents.md) · [Agent skill](skills/davflare/) · [Testing](TESTING.md)

## Credits and license

Davflare started as a fork of [FlareDrive](https://github.com/longern/FlareDrive). [r2-webdav](https://github.com/abersheeran/r2-webdav) provided the WebDAV implementation, and [HamHome](https://github.com/bingoYB/ham_home) inspired the bookmark interface. Licensed under [MIT](LICENSE).
