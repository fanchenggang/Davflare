# Davflare

[English](README.md) · **中文**　|　[部署指南](docs/deploy.zh-CN.md) · [下载书签插件](https://github.com/fanchenggang/Davflare/releases) · [使用教程](docs/guides.zh-CN.md)

Davflare 是部署在 **Cloudflare Pages + R2** 上的个人网盘和书签库。用浏览器插件收藏网页，在电脑或手机上整理书签，文件和书签都保存在自己的 R2 存储桶里。

<p>
  <img src="docs/screenshots/bookmark-library.png" width="72%" alt="书签库按文件夹和标签展示收藏的网页">
  <img src="docs/screenshots/bookmark-extension.png" width="26%" alt="浏览器插件中编辑收藏、选择分类、添加标签和备注">
</p>

## 书签库

从网页侧栏或手机导航打开「书签库」，用文件夹区分项目，用标签跨目录筛选。例如，把部署手册放进「开发文档」，再打上「生产」标签，就能和其他项目的生产入口一起找到。

- **整理**　按标题、网址、标签或备注搜索。用插件或 CLI 批量移动书签、添加或移除标签。
- **去重**　重复收藏或导入时合并标签和备注。全库去重保留最早的书签，其余移入回收站。比较网址时忽略常见跟踪参数，保留 `#` 后的内容。
- **迁移**　支持浏览器书签 HTML、Davflare JSON 和 HamHome 备份导入。导出 HTML 可换浏览器，导出 JSON 可保留标签、备注和回收站记录。[格式与迁移说明](docs/bookmarks-portability.zh-CN.md)

## 浏览器书签插件

按 `Alt+Shift+S` 收藏当前页，按 `Alt+Shift+F` 搜索书签。也可以右键收藏链接、摘录选中文字，或把网页标为「稍后阅读」。

1. 从 [GitHub Releases](https://github.com/fanchenggang/Davflare/releases) 下载并解压 `davflare-extension.zip`。
2. 在 Chrome 打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。
3. 填写 Davflare 实例地址和 WebDAV 用户名、密码。网页和插件选用同一个书签目录，默认为 `bookmarks`。

[插件使用指南](extension/README.zh-CN.md)涵盖离线收藏、书签体检、标签页分组和可选的新标签页模式。

## 网盘

拖放上传文件和文件夹，在线预览图片、视频和 PDF，用有效期和提取码控制分享。通过 WebDAV 挂载网盘或同步 Obsidian，也可以把文件夹发布为静态站点。

[网盘截图](docs/screenshots/grid-light.png) · [文件管理与备份](docs/workspace.zh-CN.md) · [WebDAV](docs/webdav.zh-CN.md) · [外部挂载](docs/mounts-guide.zh-CN.md) · [站点与图床](docs/sites.zh-CN.md)

## 快速部署

1. 在 [Cloudflare 控制台](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create) 选择 **Pages → Connect to Git**，连接此仓库或你的 Fork。
2. 框架预设选 **None**，构建命令填 `npm run build`，输出目录填 `build`。
3. 将 R2 存储桶绑定为 `BUCKET`，设置 `WEBDAV_USERNAME` 和 `WEBDAV_PASSWORD`，重新部署。使用网页书签库和插件时保持 WebDAV 开启。

使用命令行部署时，在构建完成后运行 `npx wrangler pages deploy build`。[完整部署指南](docs/deploy.zh-CN.md) · [存储容量限制](docs/storage-limits.md)

## CLI、MCP 和 API

部署支持书签接口的版本后，使用现有 API Key 即可管理文件和书签。登录 [Davflare CLI](cli/README.md) 后，可以按标签搜索、查看重复项、导出备份。

```bash
davflare bm search "部署" --tag "生产"
davflare bm duplicates
davflare bm export --format json -o bookmarks-backup.json
```

AI 助手通过 `/mcp` 的 `bookmarks` 工具操作同一书签库，脚本可调用 `POST /api/bookmarks`。删除的书签和去重移除的副本都进入回收站，永久删除需要明确确认。

[API 文档](docs/API.zh-CN.md#书签库) · [接入 AI 助手](docs/agents.zh-CN.md) · [Agent Skill](skills/davflare/) · [测试指南](TESTING.md)

## 致谢与许可

Davflare 源自 [FlareDrive](https://github.com/longern/FlareDrive)，WebDAV 实现来自 [r2-webdav](https://github.com/abersheeran/r2-webdav)，书签库交互参考 [HamHome](https://github.com/bingoYB/ham_home)。采用 [MIT 许可证](LICENSE)。
