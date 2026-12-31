// Each guide describes a task the user can complete on their own instance.
export const topics = [
  {
    "slug": "cloudflare-r2-drive",
    "icon": "cloud"
  },
  {
    "slug": "obsidian-sync",
    "icon": "book"
  },
  {
    "slug": "webdav",
    "icon": "sync"
  },
  {
    "slug": "bookmark-manager",
    "icon": "bookmark"
  },
  {
    "slug": "image-hosting",
    "icon": "image"
  },
  {
    "slug": "mcp",
    "icon": "terminal"
  }
];

export const categories = [
  {
    id: "deploy",
    entries: [
      ["deploy-cloudflare-workers", "cloudflare-r2-drive", "cloud"],
      ["docker-s3", "cloudflare-r2-drive", "layers"],
      ["docker-minio", "cloudflare-r2-drive", "storage"],
      ["r2-storage-costs", "cloudflare-r2-drive", "storage"],
      ["r2-vs-s3", "cloudflare-r2-drive", "layers"],
    ],
  },
  {
    id: "sync",
    entries: [
      ["obsidian-remotely-save", "obsidian-sync", "book"],
      ["obsidian-sync-options", "obsidian-sync", "layers"],
      ["obsidian-windows-iphone", "obsidian-sync", "sync"],
      ["remotely-save-troubleshooting", "obsidian-sync", "terminal"],
      ["webdav-bookmark-sync", "bookmark-manager", "bookmark"],
      ["webdav-server", "webdav", "sync"],
      ["webdav-errors", "webdav", "terminal"],
      ["webdav-mount", "webdav", "sync"],
      ["legado-webdav", "webdav", "book"],
      ["hamhome-import", "bookmark-manager", "import"],
    ],
  },
  {
    id: "publish",
    entries: [
      ["publish-obsidian", "obsidian-sync", "book"],
      ["picgo-r2", "image-hosting", "image"],
      ["mcp-file-management", "mcp", "terminal"],
    ],
  },
];

const paths = {
  storage: "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0Zm0 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  import: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  heart: "M12 21 4 13C-2 6 7 0 12 6c5-6 14 0 8 7Z",
  cloud: "M6.5 18a4.5 4.5 0 0 1-.6-9A6.5 6.5 0 0 1 18.6 10a4 4 0 0 1-.6 8Z",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14",
  sync: "M3 11a9 9 0 0 1 15.5-5L21 9m0-5v5h-5m5 4a9 9 0 0 1-15.5 5L3 15m0 5v-5h5",
  bookmark: "M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z",
  image:
    "M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM3 17l5-5 4 4 5-6 4 4M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
  terminal: "M4 6l6 6-6 6m9-1h7",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  external: "M5 19 19 5M6 5h13v13",
  play: "M6 4l13 8-13 8Z",
  copy: "M9 9h11v12H9ZM5 15H3V3h11v2",
  layers: "M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
};

export function icon(name) {
  return `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
