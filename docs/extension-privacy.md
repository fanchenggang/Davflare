# Davflare Chrome extension privacy policy · Davflare 扩展隐私政策

[English](#english) · [简体中文](#中文) · [繁體中文](extension-privacy.zh-TW.md) · [日本語](extension-privacy.ja.md) · [한국어](extension-privacy.ko.md) · [Deutsch](extension-privacy.de.md) · [Русский](extension-privacy.ru.md)

Updated 2026-12-27 · 更新于 2026 年 12 月 27 日
Applies to the Davflare browser extension.
适用于 Davflare 浏览器扩展。

## 中文

Davflare 用于在你选择的 Davflare 实例、独立 WebDAV 服务器或当前浏览器中保存、整理和查找书签。我们不运营接收这些资料的默认服务器。扩展不向开发者发送统计或广告数据，不出售用户数据，不将其用于广告、信用评估或与扩展功能无关的目的。扩展对用户数据的使用和转移遵守 [Chrome 网上应用店用户数据政策](https://developer.chrome.com/docs/webstore/program-policies/limited-use)，包括有限使用要求。

### 本地体验

选择本地体验后，书签、回收站、工作区、分组规则和快照保存在当前浏览器配置的 IndexedDB 中。体验模式选择、筛选预设和侧栏收藏留在本机，原来的服务器设置会保留。切换模式不会自动上传体验数据。连接服务器后，可主动确认导入本地书签，包括文件夹路径、标签、备注和封面。本地副本会保留。卸载扩展或清除扩展数据会删除本地书签，请提前导出 JSON。主动使用外部 AI、网站检测、网页快照或 Chrome 书签导出时仍适用下方说明。

### 扩展处理哪些数据

- **连接与同步**。测试连接、保存设置或使用同步功能时，扩展使用你填写的地址、目录、用户名和密码向所选服务器发起请求。远程连接使用 HTTPS，本机回环地址也可用 HTTP。账号凭据在本机加密保存，不通过 Chrome 同步。服务器运营者可以处理请求、IP 地址、日志和存储的内容，请选择可信服务并使用专用账号。
- **书签与浏览活动**。扩展读取标签页网址和标题，在本机与书签缓存比对以显示收藏状态。它不会将浏览记录持续上报。在服务器模式下，你保存的链接、标题、文件夹、标签、备注、阅读状态、封面和时间等会同步到选定服务器。保存窗口工作区会同步相关标签页及分组信息。分组规则也可同步。导入或写回 Chrome 书签需额外授权。
- **网站图标**。在 Davflare 模式下，扩展将有效书签的站点来源（协议、主机和端口）及浏览器缓存的 PNG 图标同步到你的书签目录。图标索引不包含网页路径、查询参数或备注。此过程不访问收藏的网站或第三方图标服务。本地体验和独立 WebDAV 模式不上传图标。
- **页面内容**。你使用剪藏、摘录、截图或快照时，所选文字、图片地址、可见区域或页面 HTML 等可能包含私人信息。在服务器模式下，保存后相关内容随书签或快照同步。快照可能加载原站资源。边缘面板仅在启用的网站运行。手动检测链接会联系已授权的目标站点。浏览器本地摘要使用设备端模型。
- **网盘与分享**。在 Davflare 模式下，文件、文件名、搜索词和操作请求由你的实例处理。发布导航站、分享文件或创建公开链接可能让其他人看到所选内容。请在发布前核对范围，在服务器上撤销不再需要的分享。
- **可选的外部 AI**。仅在你指定服务并确认操作后，扩展才会向该服务发送模型名、所选或筛选出的书签标题和标签，语义搜索还会发送查询词。服务密钥用于请求认证，仅在当前对话框中使用。不会专门发送网址、备注、页面正文或 WebDAV 密码。标题、标签和查询词本身也可能包含私人信息。请先查看该服务的保留和使用政策。

### 保存期限与控制

扩展在浏览器中保留书签缓存、待同步草稿、恢复副本、通过扩展打开书签的记录、偏好和可选的 AI 地址及模型名。缓存和草稿等本地内容可能以可读形式保存。离线收藏会在恢复连接、打开扩展或浏览器启动时重试。服务器地址、书签目录、工具栏偏好、筛选预设、侧栏收藏和面板位置等可能通过 Chrome 同步到其他设备。

你可以在扩展内删除书签、清空回收站、丢弃草稿，或在 Chrome 中撤销网站和书签权限。卸载扩展会移除其本地扩展存储。服务器文件、备份、已导出内容、Chrome 书签及其他服务持有的数据需分别删除，保留期限由相应服务决定。卸载不会自动删除远端数据。请通过 [Davflare 支持页面](https://github.com/fanchenggang/Davflare/issues) 联系开发者，公开反馈中请勿提供账号、密钥、私有网址或书签内容。

## English

Davflare saves, organizes and retrieves bookmarks on your chosen Davflare instance, standalone WebDAV server or in your browser. There is no default developer-operated collection server. The extension sends no analytics or advertising data to the developer. We do not sell user data or use it for advertising, credit assessment or unrelated purposes. Our use and transfer of user data adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including the Limited Use requirements.

### Local trial

Bookmarks, trash, workspaces, grouping rules and snapshots stay in IndexedDB in this browser profile. The trial selection, filter presets and sidebar favorites stay local. Previous server settings are retained. Switching modes does not upload trial data. After connecting a server, you may confirm an import of local bookmarks including folder paths, tags, notes and covers. Local copies are retained. Export a JSON backup before uninstalling or clearing extension data, which deletes local bookmarks. The disclosures below still apply when you choose to use external AI, link checks, page capture or Chrome bookmark export.

### Data and recipients

- **Connection and sync.** Testing, setup and sync use your server address, directory, username and password to contact your chosen server. Remote connections require HTTPS. HTTP is also allowed on loopback. Account credentials are encrypted on the device and excluded from Chrome Sync. Server operators may process requests, IP addresses, logs and stored content. Choose a trusted server and a dedicated account.
- **Bookmarks and browsing activity.** The extension reads tab URLs and titles and checks URLs against a local cache to show a saved badge. It does not continuously upload your browsing history. In server modes, saved URLs, titles, folders, tags, notes, reading states, covers and timestamps sync to your server. Saving a workspace sends the associated tab and group information. Grouping rules can also sync. Reading or writing Chrome bookmarks requires additional permission.
- **Site icons.** In Davflare mode the extension syncs active bookmarks’ origins (scheme, host and port) and browser-cached PNG icons to the selected bookmark directory. This index excludes page paths, query strings and notes. Icon sync does not contact saved websites or external icon providers. Local trial and standalone WebDAV modes do not upload icons.
- **Page content.** When you clip, extract, capture or snapshot a page, selected text, image addresses, visible pixels or page HTML may include private information. In server modes, saved content syncs with bookmarks or snapshots. Snapshots may load original site resources. The edge panel runs on sites you enable. Manual link checks contact authorized destinations. Local summaries use an on-device model.
- **Drive and sharing.** In Davflare mode, your instance handles files, names, searches and operations. Publishing a directory, sharing files or creating public links can expose selected content to others. Review the selection and revoke sharing on the server when no longer needed.
- **Optional external AI.** Only after you configure a provider and confirm an operation, the extension sends model names, bookmark titles and tags from your selection or filtered results, plus the query for semantic search. A service key authenticates requests and is used only in the current dialog. URLs, notes, page bodies and WebDAV passwords are not separate inputs. Titles, tags or queries may themselves contain sensitive information. Check the provider’s retention and use policies first.

### Retention and control

The browser stores cached bookmarks, pending saves, recovery copies, records of bookmarks opened through the extension, preferences and optional AI endpoint and model names. Local content such as caches and drafts may be readable on disk. Pending saves can retry when connectivity returns, the extension opens or Chrome starts. Chrome Sync may replicate the server address, directory, toolbar preferences, filter presets, sidebar favorites and panel position across devices.

Delete bookmarks, empty trash or discard drafts in the extension. Revoke site and bookmark permissions in Chrome. Uninstalling removes local extension storage. Server data, backups, exports, Chrome bookmarks and data kept by other services require separate deletion and follow the relevant provider's retention rules. Uninstalling does not delete server data. Contact the developer through [Davflare support](https://github.com/fanchenggang/Davflare/issues). Never post credentials, private addresses or bookmark contents in public issues.
