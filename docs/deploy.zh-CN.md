# 部署

[English](deploy.md) | [中文](deploy.zh-CN.md)

[引导部署、Docker、S3 和升级](self-host.md) · [多网盘插件](../adapters/README.md)

← [README](../README.zh-CN.md)

## 一键部署到 Workers（默认）

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

1. 开通 [Cloudflare R2](https://dash.cloudflare.com/)，点击按钮，按提示连接 GitHub，确认 Worker 名称。按钮使用公开仓库默认分支。
2. 选择或创建**私有** R2 桶并确认绑定名为 `BUCKET`。填写 `WEBDAV_USERNAME` 和 `WEBDAV_PASSWORD` 两个密钥，分别作为网页与 WebDAV 共用的管理员账号和密码。不要使用示例密码。
3. 确认构建命令 `npm run build`，部署命令 `npm run deploy`，然后部署。若设置页没有显示密钥输入框，在 Worker 的 **Settings → Variables and Secrets** 补齐两个 Secret 后重新部署。
4. 打开分配的 `*.workers.dev` 地址，登录后访问 `/#/setup`。先确认 R2 读写和 WebDAV 检查通过，再配置域名和客户端。

[官方部署按钮](https://developers.cloudflare.com/workers/platform/deploy-buttons/)从根目录 `wrangler.toml` 读取 R2 绑定，从 `.dev.vars.example` 读取密钥名。自行连接 Git 时，Workers Builds 使用仓库根目录和上面两个命令。建议使用 Node.js 24。预览环境使用单独的测试桶、密钥和域名。

## Workers 命令行部署

在仓库根目录执行。先确认 `wrangler.toml` 的 `name` 和 `bucket_name` 属于目标实例。新建桶可运行 `npx wrangler r2 bucket create webdav`。已有数据时直接填写原桶名，跳过建桶。

```sh
npm ci
npx wrangler login
npm run build
npm run deploy -- --dry-run
```

首次发布时，在仓库外创建只含 `WEBDAV_USERNAME=...`、`WEBDAV_PASSWORD=...` 的私有 dotenv 文件，填入真实凭据。文件路径按实际情况替换。

```sh
npm run deploy -- --secrets-file /private/path/davflare.env
```

后续更新执行 `npm run build && npm run deploy`。轮换密钥用 `npx wrangler secret put WEBDAV_PASSWORD`。不要把凭据写入 `vars`、源码或 Git。`.dev.vars` 只用于本地开发。

原生入口 `worker/index.ts` 导出 `fetch`，`worker/routes.ts` 按路径和方法分发请求，直接使用 `functions/` 内的业务模块。Workers 无需编译 Pages Functions。请保留 `assets.run_worker_first = true`，让域名隔离、密码检查和路由开关先于静态文件生效。网盘使用哈希路由，保留路径下的未知接口返回 404。静态资源请求也会调用 Worker，计入 [Workers 用量](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)。

## 继续使用 Pages

已有 Pages 实例可保留项目、域名和 R2。将原来的自定义配置同步到 `pages/wrangler.toml`，核对项目名、桶名、服务绑定和环境变量。`pages/functions/[[path]].ts` 只负责把请求交给同一个路由，并将网盘静态文件交还 Pages。

- **Git 集成**。将 Pages 根目录设为 `pages`，框架选择 None，构建命令填 `cd .. && npm ci && npm run build:pages`，输出目录为 `build`（相对于 `pages/`）。在 Pages 项目设置中配置两个登录密钥，分别检查生产与预览配置并重新部署。
- **命令行**。在仓库根目录登录 Wrangler 后执行以下命令。脚本自动切换到 `pages/`，避免读到根目录的 Workers 配置。

```sh
npm ci
npm run build:pages
npm run deploy:pages
```

## 从 Pages 切换到 Workers

1. 记录原有 DNS、域名绑定、变量和密钥来源。先用独立测试桶和临时域名验证 Worker。正式切换前暂停写入，完成或取消进行中的分片上传，避免不同版本同时写入同一个桶。
2. 生产 Worker 绑定原来的 `BUCKET`，按需恢复独立 `HISTORY` 桶、原 `MOUNTS_KEY`、服务绑定、账号密码及 `SITES_HOST`。无需复制 R2 对象。核对 `/#/setup`、现有分享链接、书签、上传下载和 WebDAV。
3. 按[官方域名迁移步骤](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains)逐一切换网盘、站点和各自定义域名。控制台切换时已有 Pages CNAME 可能冲突，可先通过临时 Worker Route 验证。记录回退方式，切换期间可能短暂中断。
4. `*.pages.dev` 不会自动转到 `*.workers.dev`。若要保留旧地址，请保留原项目并控制写入，或更新客户端地址和已发出的链接。验证完成前保留 Pages 回退能力。若需回退，先停写，再撤销临时路由或恢复原域名绑定和 DNS。回退部署不会撤销 R2 数据变更。

## 本地运行与可选配置

复制 `.dev.vars.example` 到根目录 `.dev.vars`（Pages 使用 `pages/.dev.vars`），填写本地测试凭据。两种模式都使用本地模拟 R2。

| 目标 | 在仓库根目录执行 | 默认端口 |
| --- | --- | --- |
| Workers | `npm run build && npm run dev` | 8787 |
| Pages | `npm run build:pages && npm run dev:pages` | 8788 |

- `WEBDAV_PUBLIC_READ` 默认 `0`。需要公开读取时，在对应 Wrangler 配置中改为 `1`。`TRASH_RETENTION_DAYS` 默认 `30`，设为 `-1` 关闭自动清理。
- 静态站点和图床需给同一部署绑定独立域名，并设置 `SITES_HOST=sites.example.com`，只填主机名。切勿使用网盘管理域名。详见[站点配置](sites.zh-CN.md)。
- [版本历史](workspace.zh-CN.md)使用独立私有 `HISTORY` 桶。[外部存储](mounts.zh-CN.md)需要 `MOUNTS_KEY`。只用 R2 网盘时可跳过这两项。

## 功能开关

拥有者在设置页（`#/settings`，账号菜单）开关五项能力。配置存在 R2 的 `_$flaredrive$/config.json`，部署后仍保留，**不要**写进 `wrangler.toml`。默认全部**开启**。

| 开关 | 关闭后 |
| --- | --- |
| WebDAV | 隐藏 WebDAV 按钮/面板。客户端无法挂载 `/webdav`（404）。网页端文件管理仍走会话接口。 |
| MCP | `POST /mcp` → 404；隐藏 API 面板里的 MCP 说明。 |
| API Key | 隐藏密钥管理。Bearer / `X-Api-Key` 开放接口返回 401。网页会话接口不受影响。**MCP 也会 404/不可用**（因为它用 API Key 鉴权）。 |
| 静态站点 | 隐藏 `#/sites`。`SITES_HOST` 上的 slug 站点 404。不会删除 `sites/` 下的对象。 |
| 图床 | 隐藏图床界面。`SITES_HOST` 上的 `/i/*` 404。不会删除已存图片。 |

`SITES_HOST` 为空时，基础设施层仍不对外提供站点/图床。绑定主机后，站点与图床开关是额外的产品开关。

在界面里切换：

1. 从账号菜单打开 `#/settings`。
2. 切换任意开关。关闭开关不会删除已有文件。
3. MCP 依赖 API Key：Key 关闭时，即使 MCP 打开，`/mcp` 也是 404。站点和图床的公开地址还需要 `SITES_HOST`。

部署完成后可打开 `#/setup`（设置页也有入口）做会话级检查清单：R2 读写、WebDAV PROPFIND、五个功能开关、`SITES_HOST`、以及 MCP `tools/list`（尚未创建 API 密钥时跳过，不会自动造密钥）。适用项全部通过后，页面提供一键复制 Cursor `mcp.json`（`url` + `Bearer <apiKey>` 占位符）。

另见 [webdav.zh-CN.md](./webdav.zh-CN.md)、[sites.zh-CN.md](./sites.zh-CN.md)、[API.zh-CN.md](./API.zh-CN.md)。
