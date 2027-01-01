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

## 可选的 D1 文件索引

纯 R2 部署不需要改配置或迁移数据。需要加速全盘搜索、目录子项计数和文件管理中心的容量分析时，可以为每个网盘绑定一个独立的空 D1 数据库。

1. 在 Cloudflare 控制台创建 D1 数据库，给 Worker 或 Pages 项目添加名为 `FILE_INDEX` 的 D1 绑定。不要把它配置成文本变量。生产和预览环境各用独立的桶和数据库。
2. 使用 Wrangler 部署时，取消根目录 `wrangler.toml` 或 `pages/wrangler.toml` 中 `[[d1_databases]]` 示例的注释，填写实际数据库名称和 ID，再重新部署。保留现有 `BUCKET`。
3. 登录后打开 **设置 → 存储容量**。首次使用会自动建表、分批扫描，页面打开时会持续推进。关闭页面会保留进度，下次查看容量、搜索、统计目录或读取文件清单时继续。无需手工执行 SQL，也无需配置定时任务。

**数据和一致性**　文件内容、配额账本和书签库仍保存在 R2。D1 保存对象路径、大小等元数据和搜索索引，包含内部对象的键与大小，请按私有数据保护。通过 Davflare 写入、移动、删除或完成分片上传后会更新索引。若未配置外部写入同步，直接修改 R2 后请在设置中选择 **重建索引**。单独恢复数据库后也要重建。容量账本需要单独执行「重新统计」。

**可用性与费用**　重建时和 D1 不可用时，搜索和分析回退到 R2。移除绑定即可恢复纯 R2 模式，原数据库仍需自行管理。建索引会产生 R2 列表请求和 D1 读写。文件名精确匹配使用普通索引，三个及以上字符的路径子串使用 FTS5，较短的子串可能扫描较多行。大批量写入或重建可能耗尽当日额度。参阅 [D1 计费](https://developers.cloudflare.com/d1/platform/pricing/)。

自动化管理可使用拥有者凭据调用 `GET /api/storage`。绑定后返回的 `fileIndex.phase` 为 `clearing`、`building`、`busy`、`ready` 或 `unavailable`，`scanned` 是本轮已扫描对象数。使用 `PATCH /api/storage` 发送 `{"action":"rebuildIndex"}` 启动一次重建，之后用 GET 推进。存在写入时，重建请求可能返回 409，请稍后重试。

**多域名部署**　同一项目绑定多个域名时，可用文本变量 `FILE_INDEX_HOST=drive.example.com` 限定使用索引查询和重建功能的域名。只填主机名，不填协议和路径。省略时所有入口均可查询索引。其他域名继续读取 R2，同一项目下各入口的写入都会维护共享索引。

**可选的外部写入同步**　D1 可以单独使用。其他应用也会直接写桶时，可让一个 Worker 通过 Cloudflare Queues 接收 R2 通知，或仅定时核对。两种方式可以一起使用。Pages 可继续提供网盘服务，无需迁移或添加队列绑定。[配置与回退步骤](worker-index-sync.zh-CN.md)

## 可选的 WebDAV 成员

保持 WebDAV 开启，设置 `WEBDAV_PUBLIC_READ=0`，提前建好要共享的目录。在 Worker 或 Pages 的加密 Secret `WEBDAV_MEMBERS` 中保存 JSON 数组，替换下方示例密码后重新部署。不要把密码提交到仓库。省略此 Secret 时保持原有单账号行为。公开读取模式不启用成员权限，文件仍可公开读取。

```json
[{"username":"guest","password":"<独立强密码>","role":"reader","root":"team"},{"username":"writer","password":"<另一独立强密码>","role":"editor","root":"team/docs"}]
```

最多 100 名成员，用户名必须唯一且区别于网盘拥有者。客户端以成员账号直接连接 `/webdav/team/` 或其获授权的子目录。根路径相对于主桶，不带首尾斜线。`reader` 仅允许 GET、HEAD 和 PROPFIND。`editor` 还可在目录下用 PUT 新建或覆盖文件、用 MKCOL 建目录。删除、移动、复制、锁定、分片和管理接口均不开放。依赖临时文件改名或锁定的客户端可能无法保存。成员没有独立网页工作区。移除成员后重新部署即可撤销访问。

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
