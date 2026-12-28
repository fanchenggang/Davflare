# Davflare 使用教程

[English](guides.md) · [中文](guides.zh-CN.md) · [README](../README.zh-CN.md)

## 按项目和环境整理书签

1. 在[浏览器插件](../extension/README.zh-CN.md)中按 `Alt+Shift+S`，把当前页存入 `示例项目/测试`，加上 `示例项目` 和 `测试` 两个标签。备注里可以写明入口用途。
2. 在手机或电脑打开「书签库」，搜索 `示例项目 测试`。如果找不到新收藏，先核对两端的实例地址和书签目录是否一致。
3. 需要批量整理时，在插件中多选书签后移动和打标，或登录 [CLI](../cli/README.md#书签库)，先查出书签 ID，再更新选中项。

```bash
davflare bm list --folder ""
davflare bm search "示例项目"
davflare bm move "$id1" "$id2" --folder "示例项目/测试"
davflare bm tag "$id1" "$id2" --tags "示例项目,测试"
davflare bm list --folder "示例项目/测试" --tag "测试"
```

将 `$id1` 和 `$id2` 换成查询结果里的实际 ID。批量去重前可先用 `davflare bm duplicates` 查看重复组，再导出 [JSON 备份](bookmarks-portability.zh-CN.md)。

## 10 分钟搭一个免费的 Obsidian 同步

用 Obsidian 社区插件 [Remotely Save](https://github.com/remotely-save/remotely-save) 把库同步到 Davflare 的 WebDAV（`/webdav`），多台设备共用一份，不用额外服务器。

1. 按[部署指南](deploy.zh-CN.md)部署 Davflare，`#/settings` 里 WebDAV 开关保持打开（默认开）。
2. 打开网盘 → 顶栏 **WebDAV** → **Obsidian 同步** 卡片，点「复制服务器地址」（形如 `https://<你的域名>/webdav/`）和「复制用户名」。密码就是 `WEBDAV_PASSWORD`（网页登录密码），卡片里不显示。
3. Obsidian → 设置 → 第三方插件。新建的库要先点「**退出受限模式**」（开启社区插件），之后才会出现「**浏览**」按钮；点「浏览」，搜索安装并启用 **Remotely Save**。
4. Remotely Save 设置里：
   - 选择远程服务：**Webdav**
   - 服务器地址 / 用户名 / 密码：填第 2 步的内容
   - 鉴权类型：**basic**
   - 发送到服务器的 Depth header：保持默认 **只支持 depth='1'**
   - 远端基文件夹：留空（默认用库名，在 WebDAV 根目录下建同名文件夹）；两台设备库名不同时，改成同一个名字（单层，不能含 `/`），改完要点旁边的「**确认**」，再在弹出的对话框里点「**确认修改**」，否则不会保存
5. 点「检查可否连接」→「检查」，看到连接成功的提示。
6. 点左侧边栏的 Remotely Save 图标同步一次。第一次同步前插件会弹出「**同步算法有重大更新**」说明：勾选两个复选框后点「**同意**」（点「不同意」会停用插件）。
7. 第二台设备：建议先**新建一个同名的空库**，按第 3–5 步同样配置，再同步一次就能拿到同样的内容。

已实测（本地 `wrangler pages dev` + 与插件相同的 `webdav` 客户端，按 Remotely Save 0.5.25 的请求序列模拟两台设备双向同步）：中文文件名、空格、`+ & ' % #` 等特殊字符、多层目录、空目录、PNG / PDF 附件、5MB / 12MB 大文件、删除、文件改名、目录改名，以及 depth='1' 与 depth='infinity' 两种列目录方式。

限制：单个文件需小于 100MB（Cloudflare 单次请求体上限）。超过 100MB 的请求会被 Cloudflare 直接拦下、返回它的通用 413 页面，所以请在 Remotely Save 设置里把「跳过大文件」（Skip Large Files）阈值设到 100MB 以下；Remotely Save 把改名同步为「删除旧文件 + 上传新文件」。

## 2 分钟把 Davflare 接到 Claude / Cursor

把 Cursor 或 Claude Desktop 接到同源 `POST /mcp`，用一把 API Key 即可。

1. 部署 Davflare，打开 `#/settings`，保持 **API Key** 与 **MCP** 开启，创建一把密钥。
2. 在 **接入 Claude / Cursor MCP** 卡片上复制或下载：
   - **Cursor** → `mcp.json`（`url` + `Authorization: Bearer ${env:DAVFLARE_API_KEY}`）
   - **Claude Desktop** → `claude_desktop_config.json`（`mcp-remote` 桥接；启动前把 `DAVFLARE_API_KEY` 写进环境变量）
3. 重启客户端，让它调用 `tools/list`。

说明与样例：[docs/agents.zh-CN.md#2-分钟把-davflare-接到-ai-助手](agents.zh-CN.md#2-分钟把-davflare-接到-ai-助手) · [`agents/examples/mcp-export/`](../agents/examples/mcp-export/)。

## 两分钟免费 R2 AI 工作区（官方 skill）

让 Cursor / Claude / Codex 把你的 Davflare 网盘当工作区：存文件、建分享链接、`publish_site` 发布到 `sites/{slug}/`——通过同源 `/mcp` 和 Open API。

1. 部署 Davflare；`#/settings` 保持 **API Key** + **MCP** 开启并创建密钥。
2. 先接线：设置页 → **接入 Claude / Cursor MCP**（或 [`agents/examples/mcp-export/`](../agents/examples/mcp-export/)）。设置 `DAVFLARE_API_KEY`，文件里不要写明文 `fd_…`。
3. 安装技能：
   ```bash
   npx skills add fanchenggang/Davflare --skill davflare -g -a cursor
   ```
   或设置页 → **Agents 技能（官方 skill）** → 复制 / 下载 `SKILL.md` 到 `~/.cursor/skills/davflare/`。
4. 让助手执行 `tools/list`，再试 `list` / `publish_site`（见 [`agents/examples/hello-site/`](../agents/examples/hello-site/)）。

**Agents 技能**教 agent 怎么用；**接入 Claude / Cursor MCP** 只导出 `mcp.json`。说明：[docs/agents.zh-CN.md#官方-skill](agents.zh-CN.md#官方-skill) · [`agents/examples/davflare-skill/`](../agents/examples/davflare-skill/) · [`skills/davflare/`](../skills/davflare/)。

## 10 分钟自建 Pastebin（文本快传）

网页端顶栏点 **文本快传**（移动端在「创建」菜单里）：粘贴文本 → 选过期时间与可选提取码 → 生成分享链接。文件会写成当前目录下的 `.txt`，再走现有 `/api/shares`。

打开链接即可等宽预览全文、一键复制，或下载 `.txt`。有提取码时先输入提取码（与普通分享相同）。适合临时传代码片段、日志、会议纪要。

脚本侧仍可用：`PUT /webdav/.../note.txt` 后 `POST /api/shares`，落地页对 `Content-Type: text/plain` 自动走等宽预览。

## 10 分钟把 R2 当成免费备份盘（定时同步）

使用 [Davflare CLI](../cli/README.md) 的 `sync` 命令定时备份文件。

1. `npm i -g davflare-cli`，再 `davflare login --server https://<你的域名>`（CI 则用 Secrets：`DAVFLARE_SERVER` / `DAVFLARE_KEY`）。
2. 打开 `#/settings` → **定时备份** → 复制 **push** 或 **pull** 的 crontab 行（密钥只在 `~/.config/davflare`，不进复制文本）。
3. `crontab -e` 粘贴；或把 [`agents/examples/backup-cron/github-actions-backup.yml`](../agents/examples/backup-cron/github-actions-backup.yml) 拷进你仓库的 workflows。

样例：[`agents/examples/backup-cron/`](../agents/examples/backup-cron/)。同步语义见 [cli/README.md](../cli/README.md)。

## 十分钟挂上软件下载页（「R2 上的 Releases」）

选中一个放安装包 / zip 的文件夹 → **发布为软件下载页**。Davflare 把文件复制进 `sites/{slug}/`，生成带 **文件名、大小、SHA-256** 的下载页；同目录若有 `README.md` 会渲染成更新说明。复制 `https://<SITES_HOST>/{slug}/`。

1. 部署并配置 `SITES_HOST`，保持 **站点** 开启。
2. 文件管理器里打开含 `.zip` / `.exe` / `.dmg` 等的文件夹（或选中该文件夹）→ **发布为软件下载页**。
3. 复制 `https://<SITES_HOST>/{slug}/` 发给别人即可。

样例：[`agents/examples/folder-downloads/`](../agents/examples/folder-downloads/)。

## 十分钟挂上 PDF 资料库 / 电子书架

选中一个 PDF（可选 EPUB）文件夹 → **发布为 PDF 资料库**。Davflare 把文件复制进 `sites/{slug}/`，生成带 **文件名、大小、浏览器打开/下载** 的书架页；源文件若已有缩略图会复制为封面。复制 `https://<SITES_HOST>/{slug}/`。

1. 部署并配置 `SITES_HOST`，保持 **站点** 开启。
2. 文件管理器里打开含 `.pdf` / `.epub` 的文件夹（或选中该文件夹）→ **发布为 PDF 资料库**。
3. 复制 `https://<SITES_HOST>/{slug}/` 发给别人即可。

样例：[`agents/examples/folder-bookshelf/`](../agents/examples/folder-bookshelf/)。

## 十分钟挂上播客客户端

选中一个音视频文件夹 → **发布为播客 / RSS**。Davflare 把媒体复制进 `sites/{slug}/`，写出 **RSS 2.0** 的 `feed.xml`（enclosure 直链 `SITES_HOST`）和简易列表播放页。

1. 部署并配置 `SITES_HOST`，保持 **站点** 开启。
2. 文件管理器里打开含 `.mp3` / `.m4a` / `.mp4` 等的文件夹（或选中该文件夹）→ **发布为播客 / RSS**。
3. 复制 `https://<SITES_HOST>/{slug}/feed.xml`，粘贴到 Apple 播客 / AntennaPod / 小宇宙 等客户端。

样例：[`agents/examples/podcast-rss/`](../agents/examples/podcast-rss/)。

## 从手机上传文件（iOS 快捷指令 / Android）

从系统分享菜单把照片或文件上传到 R2。打开 `#/settings` → **手机一键上传（iOS 快捷指令 / Android）**：复制填好的上传地址 / 鉴权头，自建一条 iOS 快捷指令（或把 curl 粘进 Android HTTP Shortcuts）。复用现有 `POST /api/upload`（网盘目录）与 `POST /api/images`（公开 CDN）。

样例：[`agents/examples/mobile-upload/`](../agents/examples/mobile-upload/)。

## 粘贴截图，两秒拿 CDN 链

在**文件管理器**、**`#/images` 图床页**或**`#/settings`（图床客户端卡片）**按 **Ctrl/Cmd+V**，剪贴板里是截图就会上传到现有 `POST /api/images`，在提示中一键复制 `https://<SITES_HOST>/i/{id}`。在文件管理器里同一张图还会入队到当前目录。

顶栏「文本快传」仍只处理文本分享；粘贴图片不会打开文本 Paste 对话框。

说明样例：[`agents/examples/paste-image-host/`](../agents/examples/paste-image-host/)。

## 10 分钟把 R2 变成 Markdown 图床

通过 PicGo、ShareX 或 Typora 把图片上传到自己的 R2。生成的图片链接可以公开访问。

1. 部署并配置 `SITES_HOST`，保持 **API Key** 与 **图床** 开启，创建一把密钥（`fd_…`）。
2. 打开 `#/settings` → **图床客户端**：
   - **ShareX** — 下载 `.sxcu`，替换 `YOUR_API_KEY` 后导入。
   - **Typora** — 复制一行 Custom Command 的 curl（先换密钥；`$1` 为本地文件）。
   - **PicGo / PicList** — 安装 [`picgo-plugin-davflare`](../picgo-plugin-davflare/)（本地目录，或仓库主人 npm publish 后 `picgo install picgo-plugin-davflare`）。
3. 上传一张测试图（或在文件管理器 / `#/images` / 设置页 **Ctrl/Cmd+V** 粘贴截图）；公开地址为 `https://<SITES_HOST>/i/{id}`。

说明：[docs/sites.zh-CN.md#10-分钟把-r2-变成-markdown-图床](sites.zh-CN.md#10-分钟把-r2-变成-markdown-图床) · [`agents/examples/image-host-export/`](../agents/examples/image-host-export/) · [`picgo-plugin-davflare/`](../picgo-plugin-davflare/)。
