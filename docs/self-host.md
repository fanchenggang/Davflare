# Run Davflare · 部署与升级

Choose one path. Use Node 24 for the build and run commands from the repository root. The demo never connects to a drive.
从仓库根目录运行，建议 Node 24。下列方案任选一种，官网和 Demo 可单独部署。

## Website and demo · 独立官网与演示

```sh
git clone https://github.com/fanchenggang/Davflare-Website.git ../Davflare-Website
cd ../Davflare-Website
npm ci
npm run build
python3 -m http.server 8711 --bind 127.0.0.1 -d dist-site
```

The [official site](https://davflare.com/) is deployed by [Workers Builds](https://github.com/fanchenggang/Davflare-Website/blob/main/website/README.md) from the Davflare-Website main branch. For local testing, open [English](http://127.0.0.1:8711/) or [中文体验](http://127.0.0.1:8711/zh/demo/). Publish only `dist-site/` on a separate static origin. The manual **Publish product site and local demo** workflow publishes the main branch to GitHub Pages once Pages is configured for Actions.

[官网](https://davflare.com/zh/)由 Workers Builds 跟踪 Davflare-Website 的 main 分支，自动构建发布。演示文件仅在标签页内存中，分享按钮展示收件人视角。刷新会重置。样例 PDF 和视频随站点提供，本地选取的文本只读取前 64 KiB。只发布 `dist-site/`，不要将整个仓库、私有网盘构建产物或配置目录作为官网。GitHub Pages 工作流只接受手动触发，不会随推送上线。

## Cloudflare Workers

[Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare) · [Workers setup and migration](deploy.md) · [默认部署与迁移指南](deploy.zh-CN.md)

## Cloudflare Pages

[Dashboard setup](deploy.md) · [控制台部署](deploy.zh-CN.md) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

```sh
npm ci
npm run deploy:guided -- --check-build --project=my-davflare --bucket=my-davflare
npm run deploy:guided -- --project=my-davflare --bucket=my-davflare
npm run deploy:guided -- --project=my-davflare --bucket=my-davflare --apply
```

Use `--check-build` to compile the staged deployment locally. Running without flags prints the plan. Only `--apply` asks you to confirm resource creation. Use a new project name and a dedicated bucket. Add `--existing-bucket` only to reuse a bucket you control. The wizard builds a temporary Pages project, logs in via Wrangler unless an API token is supplied, sets secrets and reads back the authenticated setup diagnostics. Set `WEBDAV_PASSWORD` via your secret manager or retrieve the generated credentials once from `.davflare-<project>.env`. Keep that file private. Choose the account with `CLOUDFLARE_ACCOUNT_ID` if necessary.

`--check-build` 在本地验证完整部署包，不带参数时只预览，带 `--apply` 时输入项目名确认。需要已开通 R2 的账号，可能产生费用。默认新建项目和桶，指定 `--existing-bucket` 可复用专用桶。已有 Pages 项目请走下方升级步骤。向导失败不会删除已创建的资源，重新运行前先到控制台核对。检查 R2、WebDAV 与功能开关，通过后再按需配置独立的 `SITES_HOST`。设置中的容量限制不能限制整个账号的请求费用。

## Docker

Docker requires a dedicated private S3-compatible bucket and credentials scoped to it. The provider must support conditional writes (`If-Match` and `If-None-Match`), multipart uploads, range reads, listing and object metadata. Verify these with an empty bucket first.

Docker 部署需要专用的私有 S3 兼容桶。先创建配置文件，再填入真实的桶名、服务地址、区域和专用凭据。缺少 `S3_BUCKET` 时服务会停止启动。只需浏览其他桶时，可使用[只读适配器](../adapters/README.md)。

```sh
umask 077
test -e deployment/.env || (printf 'WEBDAV_USERNAME=admin\nWEBDAV_PASSWORD='; openssl rand -hex 24) > deployment/.env
```

Add these values to `deployment/.env` and replace the examples. Omit `S3_ENDPOINT` for the default AWS endpoint.

```ini
S3_BUCKET=davflare-private
S3_ENDPOINT=https://s3.example.org
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=replace-me
AWS_SECRET_ACCESS_KEY=replace-me
S3_PATH_STYLE=true
```

```sh
docker compose up -d --build
```

Open [localhost](http://localhost:8080) with the credentials from `deployment/.env`. For a reverse proxy, set `PUBLIC_ORIGIN=https://drive.example.org`, require HTTPS and forward the original Host header. Use a separate domain for `SITES_HOST`. Streamed uploads may use temporary disk space while in progress.

默认仅开放本机 8080 端口。通过反向代理访问时，保留 Host 并配置 HTTPS 公网地址。公开站点需使用独立域名。分片和流式上传会短暂使用容器临时磁盘。更换存储桶不会迁移文件。

For an isolated test, install `moto[server]==5.2.7` in a Python virtual environment and activate it so `moto_server` is on PATH. Run `npm ci && npm ci --prefix deployment && npm run build && npm run build:server && npm run test:runtime`. The test creates a temporary S3 service on loopback and verifies the uploaded object after a restart. Run `node --env-file=deployment/.env deployment/server.mjs` to serve the configured application directly.

## Upgrade

Back up your data and credentials first. Stop uploads and complete or cancel old multipart sessions. Update a trusted checkout, review configuration changes and rebuild. The Settings page checks GitHub releases only when asked. It uses the bundled extension version as a reference, not the deployed commit hash.

- **Workers** — Check the root `wrangler.toml`, then run `npm ci && npm run build && npm run deploy`.
- **Pages Git** — Use the `pages` root and [Pages build settings](deploy.md#keep-using-pages), redeploy, then verify `/#/setup`. Retain your own bucket binding and secrets.
- **Pages CLI** — Confirm that `pages/wrangler.toml` matches your existing project name and bucket, then run `npm ci && npm run build:pages && npm run deploy:pages -- --project-name YOUR_PROJECT --branch main`.
- **Docker** — Preserve `deployment/.env` and the S3 bucket. Run `docker compose up -d --build`.
- **Extension** — Export a JSON backup. Replace the files in the same unpacked directory and reload the extension.

升级前备份、暂停上传、完成或取消旧分片。Workers 和 Pages 保留绑定和密钥，Docker 保留 S3 桶和配置，扩展在原目录覆盖后重新加载。升级后检查自检页、文件下载和书签同步。设置中的检查更新只在点击时请求 GitHub，比较随包扩展版本。
