// Each guide describes a task the user can complete on their own instance.
export const topics = [
  {
    slug: "cloudflare-r2-drive",
    faq: {
      en: [
        [
          "Does my bucket need public access?",
          "Keep the bucket private. Share a folder through Davflare to control expiry, passcodes and download limits. Revoke the link when the recipient is done.",
        ],
        [
          "Can I use my existing server?",
          "Yes. Docker Compose can run the drive with a dedicated S3-compatible bucket. Check conditional writes and multipart uploads with sample files first.",
        ],
      ],
      zh: [
        [
          "需要把 R2 桶公开吗？",
          "保持桶私有即可。通过 Davflare 分享文件夹，可以分别设置有效期、提取码和下载次数。对方收取后，你可以撤销链接。",
        ],
        [
          "已有服务器也能部署吗？",
          "可以。用 Docker Compose 运行网盘，接入专用的 S3 兼容桶。先用测试文件验证条件写入和分片上传，再迁入正式数据。",
        ],
      ],
    },
    icon: "cloud",
    seo: {
      en: "Self-hosted cloud drive on Cloudflare Workers and R2",
      zh: "Cloudflare R2 自建网盘与文件分享",
    },
    en: [
      "Cloudflare R2 drive",
      "Share files from a private R2 bucket without running a server. Set link expiry dates and passcodes, preview files and download folders as ZIPs.",
      "Deploy the drive on Workers and bind a private R2 bucket as BUCKET.",
      "Upload a folder, open Share and set an expiry date and passcode.",
      "Open the link in a private window to check the recipient’s view.",
    ],
    zh: [
      "Cloudflare R2 网盘",
      "用 Workers 管理私有 R2 桶，无需维护服务器。分享文件夹时可设有效期和提取码，收件人能预览文件或打包下载。",
      "在 Workers 部署网盘，将私有 R2 存储桶绑定为 BUCKET。",
      "上传文件夹，点「分享」，设置提取码和有效期。",
      "用浏览器无痕窗口打开分享链接，检查收件人能看到的文件。",
    ],
  },
  {
    slug: "obsidian-sync",
    faq: {
      en: [
        [
          "How do I avoid an empty second vault?",
          "Set the same remote base directory on both devices. Finish uploading from the device holding the complete vault before syncing the empty one.",
        ],
        [
          "Are synced notes public?",
          "Sync keeps notes in the drive. Publishing requires a separate site domain and explicit selection. Check referenced images and visible link text before publishing.",
        ],
      ],
      zh: [
        [
          "为什么第二台设备同步后还是空库？",
          "插件默认用库名作为远端目录。请核对两台设备的远端基文件夹，并确认有完整笔记的设备已上传完成，再同步空库。",
        ],
        [
          "同步后其他人能看到笔记吗？",
          "同步只更新网盘中的文件。发布文档站需配置独立域名并手动选择笔记。发布前请核对引用图片和链接文字，避免泄露私人信息。",
        ],
      ],
    },
    icon: "book",
    seo: { en: "Obsidian sync over WebDAV with Remotely Save", zh: "Obsidian 多端同步与笔记发布" },
    en: [
      "Obsidian sync",
      "Sync your Obsidian vault over WebDAV with Remotely Save. Publish selected notes as a linked site while keeping the rest private.",
      "Back up your vault. Connect Remotely Save to your drive’s /webdav/ address.",
      "Sync one device at a time and verify a test note on both devices.",
      "To publish, set a separate SITES_HOST. Review selected notes and linked images before going live.",
    ],
    zh: [
      "Obsidian 同步",
      "用 Remotely Save 通过 WebDAV 在电脑和手机间同步 Obsidian 笔记，选取部分笔记发布成互相链接的文档站。",
      "先备份笔记库，在 Remotely Save 中填入网盘的 /webdav/ 地址。",
      "依次同步两台设备，确认测试笔记和附件都能打开。",
      "需要发布时，先设置独立的 SITES_HOST，再逐项核对公开笔记和引用的图片。",
    ],
  },
  {
    slug: "webdav",
    faq: {
      en: [
        [
          "Which URL should I enter?",
          "Copy the HTTPS address ending in /webdav/ from the drive. Use the WebDAV username and password set at deployment. The public image domain cannot serve WebDAV.",
        ],
        [
          "What if an upload returns 413?",
          "Davflare accepts WebDAV uploads under 100 MB per file. Upload larger files in chunks through the web drive. Configure sync clients to skip oversized files.",
        ],
      ],
      zh: [
        [
          "客户端要填哪个地址？",
          "从网盘面板复制以 /webdav/ 结尾的 HTTPS 地址，使用部署时的用户名和密码。公开图床和站点域名不提供 WebDAV 服务。",
        ],
        [
          "上传返回 413 怎么办？",
          "Davflare 的 WebDAV 单文件上传需小于 100 MB。大文件可以通过网页版分片上传，自动同步工具里可设置跳过超大附件。",
        ],
      ],
    },
    icon: "sync",
    seo: { en: "Self-hosted WebDAV server for file sync and rclone", zh: "自建 WebDAV 服务与 rclone 挂载" },
    en: [
      "WebDAV",
      "Connect rclone, a desktop file manager or a sync app to Davflare over HTTPS. Access files stored on R2 or S3 from multiple devices.",
      "Enable WebDAV in Settings. Use HTTPS and append /webdav/ to the drive URL.",
      "Enter your WebDAV username and password in the client.",
      "Create a test file in the client and check that it appears in the web drive.",
    ],
    zh: [
      "WebDAV 挂载",
      "把 R2 或 S3 上的文件接入桌面文件管理器、rclone 和同步工具，通过 HTTPS 在多台设备访问自己的网盘。",
      "在设置里开启 WebDAV，在网盘的 HTTPS 地址后加上 /webdav/。",
      "在客户端填写 WebDAV 用户名和密码。",
      "用客户端创建一个测试文件，打开网页版网盘确认文件已同步。",
    ],
  },
  {
    slug: "bookmark-manager",
    faq: {
      en: [
        [
          "Can I use the extension without a drive?",
          "Local mode stores saves in the current browser profile. For multiple devices, connect a compatible WebDAV account and choose the same folder on each device.",
        ],
        [
          "Will it change my Chrome bookmarks?",
          "The extension has its own library. Import existing browser bookmarks when ready. Export HTML for browser compatibility or JSON to retain notes, tags and trash.",
        ],
      ],
      zh: [
        [
          "没有自建网盘可以用吗？",
          "可以在本地模式收藏，数据保存在当前浏览器配置中。需要跨设备使用时，连接兼容的 WebDAV 服务，在两端选择同一书签目录。",
        ],
        [
          "会自动改动 Chrome 书签栏吗？",
          "扩展使用独立书签库，按需导入浏览器书签。迁移到其他浏览器时可导出 HTML，保留备注、标签和回收站数据时建议另存 JSON。",
        ],
      ],
    },
    icon: "bookmark",
    seo: { en: "Self-hosted bookmark manager with WebDAV sync", zh: "自托管书签管理与 WebDAV 书签同步" },
    en: [
      "Browser bookmarks",
      "Save, tag and search bookmarks in Chrome. Sync your library with Davflare or a standalone WebDAV account and import existing bookmarks.",
      "Download the standard extension or choose the edition that replaces the new tab page.",
      "Connect the extension to Davflare or a separate WebDAV account.",
      "Save a page with Alt+Shift+S. Use Alt+Shift+F to find it again.",
    ],
    zh: [
      "浏览器书签",
      "用浏览器扩展收藏网页、打标签和搜索备注。连接 Davflare 或独立 WebDAV 服务同步书签库，可导入浏览器书签和 HamHome 备份。",
      "下载标准版扩展，或选择新标签页版，让每个新标签页都打开书签库。",
      "在扩展设置里连接 Davflare 或独立 WebDAV 账号。",
      "按 Alt+Shift+S 收藏网页，再按 Alt+Shift+F 搜索刚才保存的标题。",
    ],
  },
  {
    slug: "image-hosting",
    faq: {
      en: [
        [
          "Which domain goes into PicGo?",
          "Enter the drive origin in PicGo. The drive receives uploads and returns links on the separate image domain configured with SITES_HOST.",
        ],
        [
          "Who can see my images?",
          "Anyone with the image URL can view it without signing in. Remove sensitive details before uploading. Keep private images in a regular drive folder.",
        ],
      ],
      zh: [
        [
          "PicGo 应该填网盘域名还是图床域名？",
          "在 PicGo 填网盘地址。网盘接收上传请求，返回的公开图片链接使用 SITES_HOST 指向的独立域名。",
        ],
        [
          "图片链接需要登录吗？",
          "任何拿到图床链接的人都能直接查看。上传前请遮盖敏感信息，私人图片建议存放在网盘的普通私有目录。",
        ],
      ],
    },
    icon: "image",
    seo: {
      en: "Cloudflare R2 image hosting for PicGo and Markdown",
      zh: "Cloudflare R2 图床与 PicGo 图片上传",
    },
    en: [
      "Markdown images",
      "Host images for Markdown on your own domain. Paste a screenshot in the drive or upload with PicGo and copy a public image URL.",
      "Configure a separate public SITES_HOST and enable image hosting.",
      "Paste a non-sensitive screenshot into the image hosting page.",
      "Copy its Markdown link and check it in a private browser window.",
    ],
    zh: [
      "Markdown 图床",
      "在自己的域名下搭建 Markdown 图床。粘贴截图或用 PicGo 上传图片，复制公开链接，插入笔记、博客或项目文档。",
      "配置独立的公开域名 SITES_HOST，开启图床功能。",
      "打开图床页面，粘贴一张可以公开的截图。",
      "复制 Markdown 链接，用无痕窗口验证图片能否正常显示。",
    ],
  },
  {
    slug: "mcp",
    faq: {
      en: [
        [
          "What should I try first?",
          "Start with sample files. Ask the assistant to list PDF names and sizes in one folder. Compare the result with the web drive before approving changes.",
        ],
        [
          "How do I disconnect one client?",
          "Give each client its own API key. Revoke that key in Settings and remove the client configuration when you stop using it.",
        ],
      ],
      zh: [
        [
          "第一次连接适合试什么？",
          "在测试目录里放几份公开样本，让助手只列出 PDF 的名称和大小。先与网页版核对，再决定是否允许修改。",
        ],
        [
          "如何单独停用一个客户端？",
          "为每个客户端分配独立的 API Key。停用时在设置里撤销对应的密钥，并移除该客户端的连接配置。",
        ],
      ],
    },
    icon: "terminal",
    seo: { en: "MCP file management for Claude and Cursor", zh: "用 Claude 和 Cursor 通过 MCP 管理文件" },
    en: [
      "AI assistants via MCP",
      "Connect Claude or Cursor to your drive over MCP. Search by filename and review a proposed folder structure before moving anything.",
      "Enable API keys and MCP in Settings. Create a dedicated key for your client.",
      "Export the MCP configuration for a trusted client and keep the key private.",
      "Try asking for the names and sizes of all PDFs in a folder. Review the results before allowing any changes.",
    ],
    zh: [
      "AI 助手与 MCP",
      "将 Claude 或 Cursor 接入自建网盘，通过 MCP 按名称查找文件，核对整理建议后再决定移动哪些文件。",
      "在设置中开启 API Key 和 MCP，为客户端创建专用密钥。",
      "导出 MCP 配置，接入可信客户端，妥善保管密钥。",
      "先让助手列出目录内所有 PDF 的文件名和大小，核对后再授权修改。",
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
