# Davflare Chrome extension

[English](README.md) | [中文](README.zh-CN.md)

← [README](../README.md)

Choose library storage in Settings.

- **Davflare (default)** connects to your own instance for bookmark sync, the embedded drive and site publishing.
- **Standalone WebDAV** takes a complete WebDAV root with Basic auth, MKCOL, ETags and conditional writes. Use HTTPS for remote servers. HTTP is allowed on loopback.
- **Local trial** stores bookmarks, workspaces, grouping rules and snapshots in IndexedDB in this browser profile. Export a JSON bookmark backup before uninstalling or clearing extension data.

Switching modes keeps libraries separate. After connecting a server, choose More → Import → Import from local trial in the full library. Confirm the destination and count to copy bookmarks with folder paths, tags, notes and covers. Existing server URLs (including trash) are skipped. Local copies stay intact. Trash, empty folders, snapshots, workspaces and rules are excluded.

### Chrome Web Store build

Run `npm run package:store` to create one new-tab extension. Installation opens Settings. After setup, each new tab opens the full library. Disable the extension in Chrome to restore the previous new tab. PDF uploads skip thumbnail generation in the extension. Re-enter legacy Davflare credentials that were not bound to a server. [Privacy policy](../docs/extension-privacy.md) · [Submission materials](../docs/chrome-store/README.md)

### Davflare mode

- **Settings live in the main page** — there is no standalone options page. The first launch of the extension page opens the settings view directly: paste your instance URL (Workers / Pages / custom domain, starts empty — no built-in site), bookmark directory, and WebDAV credentials; after saving and granting access you land in the drive/bookmarks view (HamHome-style: configure first, then use). The sidebar "Settings" view is always available for changes.
- **Toolbar modes:** both click-actions open the extension's own page — *drive* (default) **mounts the same React components as the web UI** to render the file manager natively (no iframe involved, so the instance's `X-Frame-Options: DENY` no longer matters), *bookmarks* opens the bookmark library view. Pick the default in Settings; right-click the toolbar icon to switch anytime. With no instance configured, a toolbar click opens the settings view directly. The first visit to the drive view asks for host permission on the instance origin (the `/api/*` endpoints send no CORS headers, so search/trash/etc. need the grant; `/webdav` is CORS-open already); an "Open in new tab" button stays as a fallback.
- **Save this page** appears in the page context menu — it merges the current tab’s title + URL into your WebDAV bookmark file. A **Save link** item does the same for any link (title = the link text, read from the right-clicked frame via `activeTab` + `scripting` — no extra host permission; falls back to the selection, then the URL), and `Alt+Shift+S` opens the save popup from any page (both shortcuts configurable at chrome://extensions/shortcuts).
- WebDAV credentials (same values as your deployment’s `WEBDAV_USERNAME` / `WEBDAV_PASSWORD`) are encrypted locally and bound to the configured endpoint; they never sync to a Google account. Saving an instance URL asks for per-site host permission (optional permissions — nothing is pre-granted).
- The standard package leaves your new tab unchanged. A separate opt-in build is described below.

One zip on the GitHub Release: `davflare-extension.zip` (toolbar + in-shell settings + bookmark library + drive view).

**Load unpacked:** Chrome → `chrome://extensions` → Developer mode → Load unpacked → select the `extension/` folder in this repo. Note: the drive view is a vite build product — run `npm ci && npm run build:extension` once before loading the source folder (without it, bookmarks and everything else work while the drive view shows a build hint; the release zip already contains the bundle).

**Release zip:** download from [GitHub Releases](https://github.com/fanchenggang/Davflare/releases), unzip, then load unpacked. A tag (`v*` / `extension-*`) or **Actions → Release extension** attaches the zip.

## Version 2.1

- **Gallery** displays saved covers, notes or site icons. Filter by cover or note, or open Read later from the sidebar.
- **Clipping** opens a review window from the context menu for selected text or HTTP(S) images. Text is appended to the source bookmark. Image bookmarks retain the image URL and source page. A small preview is included only if the page allows pixel access. The original image is not backed up. Review private URLs and notes before saving.
- **Library health** links to duplicates, missing titles, unfiled or untagged entries and locally inactive bookmarks. Check selected links only on sites with existing permission.
- **Optional AI** uses an OpenAI-compatible base URL including its version path, such as `https://example.org/v1`. HTTP is allowed on loopback. Specify an embedding model for semantic search or a chat model supporting JSON output for folder suggestions. Save the URL and model names locally if desired. The key lasts only for the current dialog. Review the selected bookmarks or current filtered results before confirming. Only titles and tags, plus the query for search, are sent. Each search computes fresh embeddings and may incur provider charges. Review and check folders before applying. Changes support undo.

- Search with multiple words or `site:example.org CSS` and combine tags, folder, date and pin filters. Choose grid, gallery, masonry or virtualized list. `Alt+Shift+F` searches cached entries. Check the shortcut settings after upgrading.
- In Davflare mode the extension syncs browser-cached icons by origin to `davflare-favicons.json` in your bookmark directory after a successful library sync. The web library only reads this file. Open the extension library first, then refresh the web library. Unchanged libraries are checked at most once every six hours unless you click Refresh in the extension. The file is limited to 2,048 origins and 2 MiB. Local trials and standalone WebDAV skip icon uploads.
- Cards use browser-cached site icons with a color-coded initial as a fallback. Hover or use Tab to show actions in the card header. Touch screens show them by default. Choose compact density under Tools to fit more cards on screen.
- Edit folders and reading status in the drawer. Drag sibling folders to reorder, or rename with a full path to move between levels. Tools manages tags, colors, folder symbols, appearance and density. Open counts cover library clicks on this device. Select links to copy, group in tabs or check via signed-out HEAD requests on permitted sites. Checks never delete data.
- The popup can update existing entries and optionally capture the visible area as a cover. Check for sensitive content before syncing. Optional on-device summaries require an available browser Summarizer model. Click suggested keywords to add tags. First matching rule wins, for example `github.com | Dev | Git,Code` or `#keyword | Folder | Tag`.
- After the first load, saves, edits, deletions and undo are committed to IndexedDB. You can close the popup once it confirms a local save. The extension batches uploads about 30 seconds after the last change and checks the server every 30 minutes. Refresh to sync immediately. Adding to a cloud collection first syncs the bookmark. Changes to different entries merge automatically. If both sides changed one entry, use Review conflicts in the library to choose a version. Both files use conditional writes. A partial upload retries only the matching JSON. Offline changes stay on this device, isolated by server, account and path. Check Tools for offline drafts created before the first load. Sync or export before clearing extension data or uninstalling.
- Deploy the updated web app and enable WebDAV to open Bookmarks from desktop or mobile navigation. Match your extension folder (default `bookmarks`). Hide this browser’s entry in Settings. Icon grid and compact published navigation layouts also require the updated server.
- Optional build: `bash scripts/package-bookmark-newtab.sh` creates `dist-extension/davflare-bookmark-newtab.zip`. New tabs open the full bookmark library. Search for `site:example.org keyword` and press Enter to open the first result, Arrow Down to focus the first, or Arrow Up to focus the last. The standard package leaves your new tab unchanged. Choose one version. A separate installation path has its own local settings.

## Historical library screenshots (round 3 redesign)

Round 3 of the library: ham_home-style compact masonry cards, a folder tree sidebar, and Trash / Duplicates views — sharing design tokens with the save popup.

![Library light](screenshots/library-light.png)

![Library dark](screenshots/library-dark.png)

## Bookmarks

The extension’s bookmark library keeps your bookmarks **on your own WebDAV** — optional on-device summaries are off by default. Requires the WebDAV feature switch to be on for your instance.

- **Storage layout** (under your instance’s `/webdav/`, directory configurable in the in-shell Settings view — default `bookmarks/`; e.g. set `qa/bookmarks` to isolate test data): `bookmarks.html` is the authoritative Netscape bookmark file that Chrome/Edge can import directly; `bookmarks.json` is a sidecar carrying tags, notes, and trash marks that the HTML format cannot hold; `workspaces.json`, `tabGroups.json`, and `snapshots.json` hold the features below. Writes go through with `If-Match` (a 412 conflict is surfaced, never silently overwritten). Writing back to browser bookmarks also prompts on same-URL overlaps (skip / update titles / cancel) — never silent overwrite.
- **Library page:** sidebar folder **tree** (expand/collapse by `/` levels; parent filters include subfolders) and tag-cloud counts; keyword search over title/URL/tags/notes with **pinyin support** (full spelling and initials, thanks to a bundled compact dictionary); time-range filter; **masonry** grid/list views; relative card timestamps (just now / Nm ago / yesterday); light/dark theme with a circular reveal on switch (falls back to an instant swap under `prefers-reduced-motion`); import from Chrome bookmarks (optional `bookmarks` permission, merge by URL) and export to `bookmarks.html`. Import / write-back call `permissions.request` inside the user-gesture (confirm pre-prompt first). If Chrome never shows the system dialog (known limitation on some unpacked Chromium builds), grant Bookmarks under `chrome://extensions` → Davflare → Details and retry. Round 4 polish: the topbar stays **sticky** with a frosted blur, rows lift on hover like cards, empty states draw **per-scene art** (library / search / trash / duplicates), and Settings shows the configured keyboard shortcuts.
- **Trash (soft delete):** deletes land in a trash view first (`deletedAt` marks live only in the JSON sidecar, the authoritative HTML stays clean); permanent deletion and emptying trash require confirmation. The trash view restores, deletes forever, or empties; re-saving a trashed URL revives it. The 6-second undo toast stays, but data safety no longer depends on it.
- **Duplicate detection:** Group URLs by ignoring tracking parameters and keeping fragments. Choose a copy per group or merge all groups. Bulk cleanup merges tags and notes into each oldest copy and moves the rest to trash.
- **In-page save panel (edge panel):** a floating handle on the screen edge opens a small save dialog right on the web page — title, URL, folder, tags, note — routed through the same WebDAV pipeline as the popup (trash revives prefill the original entry, like the popup). Enable it **per site** from the popup: only that origin is granted as an optional host permission, the panel is injected as a *dynamic* content script, and disabling unregisters it, removes the panel from the open page and revokes the site grant — except for your configured Davflare server origin, which sync needs (the popup says which happened). One click + **Allow** is enough: Chrome's prompt closes the popup, so the service worker finishes enabling from `permissions.onAdded`. `Alt+Shift+P` toggles the panel on an enabled site (Chrome does not bind a shortcut added by an update, or one that clashes — Settings and the popup show **Not set** with a button to open chrome://extensions/shortcuts); the handle docks left or right (remembered per device); dark follows the system preference; Escape closes. Nothing is injected on sites you never enabled.
- **HamHome migration (read-only):** the library page imports from a [HamHome](https://github.com/bingoYB/ham_home) sync directory on the same instance — reads `/HamHomeSync/bookmarks/meta.json` + `categories.json` and merges by URL. Descriptions become notes, tags and category folders survive, deleted rows are skipped. Boundary: our own writes stay in our format; HamHome snapshots/workspaces/tab rules (stored in its IndexedDB or app-internal JSON) are not migrated.
- **Workspaces:** save the current window — page order, pinned state, native tab-group metadata — and restore all or selected pages into a new window (duplicate URLs skipped, pinned/group state restored).
- **Tab groups:** local rule engine (domain suffix / URL / title / regex, AND-combined) that groups the current window into native tab groups with custom title/color/collapse/priority; unmatched tabs can fall back to root-domain grouping. Rules sync via `tabGroups.json`.
- **Snapshots:** capture the current page as a single self-contained HTML file (images best-effort inlined where CORS allows; scripts/iframes stripped; 8 MB cap) onto `bookmarks/snapshots/`. View, download, update, or delete from the bookmark editor. Cross-origin assets without CORS headers cannot be inlined (browser security), and restricted pages such as `chrome://` cannot be captured. Capturing a normal `http(s)` page requests that origin’s **host permission** on the Capture click (`optional_host_permissions`). Failures distinguish page load/inject vs WebDAV write. A missing `snapshots.json` (GET 404) is treated as an empty index and created on first successful capture.
- **Sidebar favorites:** pin folders, tags, or the Pinned view at the top of the sidebar (★ to add/remove; stored in `chrome.storage.sync`, not on WebDAV).
- **Omnibox:** type `df` + space in the address bar to search the cached library; on miss (or “Search library”) opens the library with `?q=` applied.
- **Storage visibility:** Settings shows estimated sizes for bookmarks HTML/JSON, workspaces, tab rules, and snapshots under `/webdav/<bookmark dir>/`.
- **Errors never fail silently:** a disabled WebDAV switch (404), missing server credentials (403), wrong credentials (401), and edit conflicts (412) each get a distinct message with a shortcut to Options.

Format mapping, HamHome import/export, and conflict rules: [docs/bookmarks-portability.md](../docs/bookmarks-portability.md).

