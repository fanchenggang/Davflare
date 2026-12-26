// Each guide describes a task the user can complete on their own instance.
export const topics = [
  {
    slug: "cloudflare-r2-drive",
    icon: "cloud",
    doc: "deploy",
    en: [
      "Cloudflare R2 drive",
      "Share a folder with an expiry date and a passcode. Recipients can preview files or download the whole folder as a ZIP.",
      "Deploy the drive on Workers and bind a private R2 bucket as BUCKET.",
      "Upload a folder, open Share and set an expiry date and passcode.",
      "Open the link in a private window to check the recipient’s view.",
    ],
    zh: [
      "Cloudflare R2 网盘",
      "给文件夹设置提取码和有效期。收件人可以逐个预览文件，也能打包下载。",
      "在 Workers 部署网盘，将私有 R2 存储桶绑定为 BUCKET。",
      "上传文件夹，点「分享」，设置提取码和有效期。",
      "用浏览器无痕窗口打开分享链接，检查收件人能看到的文件。",
    ],
  },
  {
    slug: "obsidian-sync",
    icon: "book",
    doc: "guides",
    en: [
      "Obsidian sync",
      "Sync your vault over WebDAV. Publish selected notes as a linked site while keeping the rest private.",
      "Back up your vault. Connect Remotely Save to your drive’s /webdav/ address.",
      "Sync one device at a time and verify a test note on both devices.",
      "To publish, set a separate SITES_HOST. Review selected notes and linked images before going live.",
    ],
    zh: [
      "Obsidian 同步",
      "用 WebDAV 在多台设备间同步笔记。选几篇发布成互相链接的文档站，其余笔记保持私有。",
      "先备份笔记库，在 Remotely Save 中填入网盘的 /webdav/ 地址。",
      "依次同步两台设备，确认测试笔记和附件都能打开。",
      "需要发布时，先设置独立的 SITES_HOST，再逐项核对公开笔记和引用的图片。",
    ],
  },
  {
    slug: "webdav",
    icon: "sync",
    doc: "webdav",
    en: [
      "WebDAV",
      "Connect a desktop file manager or a sync tool to your drive. Work with the same files across devices.",
      "Enable WebDAV in Settings. Use HTTPS and append /webdav/ to the drive URL.",
      "Enter your WebDAV username and password in the client.",
      "Create a test file in the client and check that it appears in the web drive.",
    ],
    zh: [
      "WebDAV 挂载",
      "把网盘接入桌面文件管理器或同步工具，在不同设备上访问同一批文件。",
      "在设置里开启 WebDAV，在网盘的 HTTPS 地址后加上 /webdav/。",
      "在客户端填写 WebDAV 用户名和密码。",
      "用客户端创建一个测试文件，打开网页版网盘确认文件已同步。",
    ],
  },
  {
    slug: "bookmark-manager",
    icon: "bookmark",
    doc: "bookmarks-portability",
    en: [
      "Browser bookmarks",
      "Save a page with a shortcut, tag it and find it in a new tab. Sync with Davflare or your own WebDAV server.",
      "Download the standard extension or choose the edition that replaces the new tab page.",
      "Connect the extension to Davflare or a separate WebDAV account.",
      "Save a page with Alt+Shift+S. Use Alt+Shift+F to find it again.",
    ],
    zh: [
      "浏览器书签",
      "用快捷键收藏网页、添加标签，在新标签页找回。可同步到 Davflare 或已有的 WebDAV 服务。",
      "下载标准版扩展，或选择新标签页版，让每个新标签页都打开书签库。",
      "在扩展设置里连接 Davflare 或独立 WebDAV 账号。",
      "按 Alt+Shift+S 收藏网页，再按 Alt+Shift+F 搜索刚才保存的标题。",
    ],
  },
  {
    slug: "image-hosting",
    icon: "image",
    doc: "guides",
    en: [
      "Markdown images",
      "Paste a screenshot and copy a public image link for your notes, blog or project documentation.",
      "Configure a separate public SITES_HOST and enable image hosting.",
      "Paste a non-sensitive screenshot into the image hosting page.",
      "Copy its Markdown link and check it in a private browser window.",
    ],
    zh: [
      "Markdown 图床",
      "粘贴截图，复制公开图片链接，插入笔记、博客或项目文档。",
      "配置独立的公开域名 SITES_HOST，开启图床功能。",
      "打开图床页面，粘贴一张可以公开的截图。",
      "复制 Markdown 链接，用无痕窗口验证图片能否正常显示。",
    ],
  },
  {
    slug: "mcp",
    icon: "terminal",
    doc: "guides",
    en: [
      "AI assistants via MCP",
      "Connect your assistant to the drive. Find files by name and review a proposed folder structure before moving anything.",
      "Enable API keys and MCP in Settings. Create a dedicated key for your client.",
      "Export the MCP configuration for a trusted client and keep the key private.",
      "Try asking for the names and sizes of all PDFs in a folder. Review the results before allowing any changes.",
    ],
    zh: [
      "AI 助手与 MCP",
      "让助手按名称查找文件，先看整理建议，再决定要移动哪些文件。",
      "在设置中开启 API Key 和 MCP，为客户端创建专用密钥。",
      "导出 MCP 配置，接入可信客户端，妥善保管密钥。",
      "先让助手列出目录内所有 PDF 的文件名和大小，核对后再授权修改。",
    ],
  },
];

const paths = {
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
