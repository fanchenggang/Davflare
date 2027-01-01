# Davflare

[English](README.md) · **简体中文** · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

[部署指南](docs/deploy.zh-CN.md) · [教程中心](https://davflare.com/zh/guides/) · [下载浏览器插件](https://github.com/fanchenggang/Davflare/releases/latest) · [❤️ 赞助作者](https://davflare.com/sponsor/?lang=zh)

**在自己的云里管理文件、收藏和知识。** 打开个人工作台，按 `Ctrl / ⌘ + K` 同时搜索文件和书签。通过 WebDAV 同步笔记，把选中的内容发布成知识库或相册。支持 Cloudflare Workers + R2 和 Docker + S3 兼容存储。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare) · [使用 Cloudflare 部署](https://davflare.com/zh/guides/deploy-cloudflare-workers/)

[**官网**](https://davflare.com/zh/) · [**在线体验**](https://davflare.com/zh/demo/) · [**Pages 向导**](docs/self-host.md#cloudflare-pages) · [**Docker**](docs/self-host.md#docker) · [**同步发布与 AI 整理**](docs/workflows.md) · [**存储插件**](adapters/README.md)

免注册试用　[搜索 R2](https://davflare.com/zh/demo/?view=files) · [预览书签合并](https://davflare.com/zh/demo/?view=bookmarks) · [查看共享相册](https://davflare.com/zh/demo/?view=share)

![个人工作台中的最近文件、常用目录、书签和站点](docs/screenshots/workspace.png)

在设置里为这台设备选择工作台、网盘或书签库作为启动页。直接打开文件夹链接时仍会进入对应目录。

如果 Davflare 帮你找回了文件或整理了收藏，欢迎在 GitHub 点 **Star**。[自愿赞助](https://davflare.com/sponsor/?lang=zh)可获得纪念徽章和暮光配色，按邮件申请署名或参与路线图投票。全部功能永久免费。

**主题集合**　把旅行照片、攻略和书签放在同一个私密集合中。先预览，再只发布选中的资料。默认保存独立副本，也可开启实时同步。自部署实例支持 Web 和扩展共用收藏。[体验示例](https://davflare.com/zh/demo/?view=collection) · [使用与升级](docs/collections.md)

**企业赞助**　[联系维护者](https://davflare.com/sponsor/?lang=zh)申请企业署名。获得双方确认后在官网赞助墙和本页展示名称与链接。个人网盘和分享页不展示企业广告。

| 使用方式 | 需要的账号 | 数据位置 |
| --- | --- | --- |
| 交互演示 | 无 | 浏览器内存，刷新重置 |
| 独立 WebDAV | 已有 WebDAV 账号 | 自选服务端 |
| Cloudflare Workers / Pages | 已开通 R2 的 Cloudflare 账号 | R2 |
| Docker | 有专用桶的 S3 兼容服务账号 | S3 兼容存储 |

<details><summary>查看网盘界面和文件操作演示</summary>

![上传、预览、分享和恢复文件的演示](docs/screenshots/demo.gif)

![Davflare 网盘的文件夹、文件预览缩略图和全盘搜索](docs/screenshots/drive-home.png)

</details>

**上手教程**　[R2 部署](https://davflare.com/zh/guides/deploy-cloudflare-workers/) · [rclone 连接](https://davflare.com/zh/guides/webdav-server/) · [Obsidian 同步](https://davflare.com/zh/guides/obsidian-remotely-save/) · [Chrome 与 Edge 书签](https://davflare.com/zh/guides/webdav-bookmark-sync/) · [WebDAV 排错](https://davflare.com/zh/guides/webdav-errors/)

**存储费用**　[R2 费用计算器](https://davflare.com/zh/guides/r2-storage-costs/) · [对比 R2 与 Amazon S3](https://davflare.com/zh/guides/r2-vs-s3/)

## 网盘

- **文件管理**　拖放上传文件和文件夹，支持大文件分片上传。按文件名全盘搜索，按类型、大小和日期筛选，在线预览图片、音视频、PDF 和文本。
- **分享与收集**　为文件或文件夹创建分享链接，设置有效期、提取码和下载次数。对方可以逐层浏览文件夹或打包下载。需要收件时，创建收集链接让对方上传文件。
- **多端同步**　通过 [WebDAV](docs/webdav.zh-CN.md) 挂载网盘，用 Remotely Save 同步 Obsidian 笔记，或[只读挂载外部存储](docs/mounts-guide.zh-CN.md)，在同一界面浏览多个来源。
- **备份与恢复**　从回收站找回误删文件。绑定独立的 `HISTORY` 存储桶后，还能恢复被覆盖的版本。[版本历史与定时备份](docs/workspace.zh-CN.md)
- **图床与站点**　粘贴截图生成 Markdown 图片链接，或把文件夹发布成静态网站、相册、软件下载页和播客 RSS。公开访问需配置 `SITES_HOST`。[配置指南](docs/sites.zh-CN.md)

## 书签库与浏览器插件

浏览网页时，按 `Alt+Shift+S` 收藏当前页，按 `Alt+Shift+F` 搜索书签。也可以右键保存链接、摘录选中文字或标记「稍后阅读」。电脑和手机都能从网盘打开同一书签库。

网盘和插件共用书签库页面，支持瀑布流、网格、列表、画廊、拼音搜索、文件夹、标签、批量整理、去重、回收站和文件导入导出。在插件里连接网盘，使用相同的账号和书签目录（默认 `bookmarks`）。在另一端刷新即可看到更改。视图偏好保存在当前浏览器。读取或写回浏览器收藏夹、管理标签页和抓取新网页快照需要插件权限。已有快照可以在网盘查看和下载。

<p>
  <img src="docs/screenshots/bookmark-library.png" width="72%" alt="书签库按文件夹和标签展示收藏的网页">
  <img src="docs/screenshots/bookmark-extension.png" width="26%" alt="浏览器插件中编辑收藏、选择分类、添加标签和备注">
</p>

- **分类与检索**　用文件夹区分项目，用标签跨目录筛选。按标题、网址、标签或备注搜索，再用插件或 CLI 批量移动书签、添加标签。
- **去重与恢复**　重复收藏或导入时合并标签和备注。全库去重保留最早的书签，其余移入回收站，永久删除需确认。匹配时忽略常见跟踪参数，保留网址片段。
- **导入与导出**　扩展在写入前展示新增、合并、跳过和失败数量，可核对标签与备注变化后再确认。可导入浏览器书签 HTML、Davflare JSON 和 HamHome 备份。导出 HTML 可迁移到其他浏览器，JSON 可保留标签、备注和回收站记录。[迁移指南](docs/bookmarks-portability.zh-CN.md)

<details>
<summary>安装浏览器插件</summary>

1. 从 [GitHub Releases](https://github.com/fanchenggang/Davflare/releases/latest) 下载并解压 `davflare-extension.zip`。希望新标签页直接打开书签库，可改用 `davflare-bookmark-newtab.zip`。
2. 在 Chrome 打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。
3. 选择 Davflare 或独立 WebDAV，填写实例地址或完整的 WebDAV 根地址及凭据。网页和插件选用同一个书签目录，默认为 `bookmarks`。从 2.3.0 起，没有服务器也可选择「本地体验」，书签仅保存在当前浏览器。

[插件使用指南](extension/README.zh-CN.md)还介绍了离线收藏、书签体检和标签页分组。

</details>

## AI 使用场景

**AI 网盘**　[按目录授权](https://davflare.com/zh/ai-drive/) · [用 MCP 或 CLI 预演改名](https://davflare.com/zh/guides/ai-file-organization/)

### 让 AI 助手操作网盘和书签

在设置中开启 API Key 和 MCP，创建密钥并将助手连接到实例的 `/mcp`。接入后，可以直接向助手提出这些请求。

| 场景 | 示例指令 |
| --- | --- |
| 整理文件 | 找出文件名包含「发票」的 PDF，列出路径和大小，等我确认后移到「财务/发票」。 |
| 交付资料 | 为「项目交付」文件夹创建一个 24 小时有效的分享链接，并设置提取码。 |
| 发布网站 | 把网盘里的 `docs-site` 文件夹发布成静态站点，返回访问地址。 |
| 写 Markdown | 把这张截图上传到图床，返回可以直接粘贴的 Markdown 图片链接。 |
| 整理书签 | 按项目把未分类书签分到生产、测试和联调目录，先列出建议，确认后再移动并打标签。 |

[接入 Claude、Cursor 等助手](docs/agents.zh-CN.md) · [安装 Davflare Agent Skill](skills/davflare/) · [同步助手的技能、规则和 MCP 配置](docs/agents.zh-CN.md#远端目录)

### 在插件里查找和整理网页

- **语义搜索**　忘了文章标题时，可以用「怎么让两台电脑同步笔记」查找相关书签。
- **分类建议**　选中一批书签，让模型建议归档目录，勾选认可的结果后再应用。
- **本地摘要**　浏览器提供可用的本地摘要模型时，可在收藏时生成网页摘要，保存为备注。

插件默认不会向 AI 服务发送数据。语义搜索和分类建议需配置兼容 OpenAI 的模型服务。确认后会向该服务发送书签标题和标签，语义搜索还会发送查询词。[模型配置与数据说明](extension/README.zh-CN.md#21-使用指南)

## 快速部署

1. 开通 Cloudflare R2，点击上方 **Deploy to Cloudflare**，授权连接 GitHub。
2. 确认私有 R2 桶绑定为 `BUCKET`，填写管理员账号 `WEBDAV_USERNAME` 和独立强密码 `WEBDAV_PASSWORD`。
3. 部署后登录 `https://<你的域名>/#/setup` 检查配置。通过 Davflare 同步书签时保持 WebDAV 开启。

默认通过 Workers 部署。已有 Pages 实例可继续使用 Pages，或保留原 R2 桶迁移。[命令行部署、Pages 兼容与迁移](docs/deploy.zh-CN.md) · [存储容量限制](docs/storage-limits.md)

[可选的 D1 文件索引](docs/deploy.zh-CN.md#可选的-d1-文件索引)可以加速搜索、目录计数和容量分析。纯 R2 用户无需修改配置。D1 可独立使用，无需 Queue。其他应用也会直接写入同一桶时，可在 Worker 上选用[队列通知或定时核对](docs/worker-index-sync.zh-CN.md)。

纯 R2 也支持[跨设备同步收藏与标签、智能文件夹和标记备份](docs/workspace.zh-CN.md#跨设备同步与恢复)。[按目录授权 WebDAV 成员](docs/deploy.zh-CN.md#可选的-webdav-成员)和操作记录默认关闭。

## CLI 与 API

登录 [Davflare CLI](cli/README.md) 后，可以先预览目录同步计划，再上传文件。脚本和 MCP 共用 API Key，可同时管理文件和书签。

```bash
davflare ls
davflare sync push --dry-run ./reports reports
davflare cp ./report.pdf reports/report.pdf
davflare bm search "部署" --tag "生产"
```

[文件 API](docs/API.zh-CN.md) · [书签 API](docs/API.zh-CN.md#书签库) · [测试指南](TESTING.md)

[参与开发与路线图](CONTRIBUTING.md) · [升级说明](docs/self-host.md#upgrade) · [☆ 在 GitHub 支持 Davflare](https://github.com/fanchenggang/Davflare)

## 致谢与许可

Davflare 源自 [FlareDrive](https://github.com/longern/FlareDrive)，WebDAV 实现来自 [r2-webdav](https://github.com/abersheeran/r2-webdav)，书签库交互参考 [HamHome](https://github.com/bingoYB/ham_home)。采用 [MIT 许可证](LICENSE)。
