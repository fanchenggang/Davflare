# Read-only providers · 只读挂载插件

The private Worker implements Davflare's existing mount protocol. Keep public routes disabled. Use a dedicated read-only account or an OAuth access token. Only the non-secret profile name is stored in the drive. Configure credentials with Wrangler secrets, never in the profile or in a public URL.

| Profile | Source | Worker secrets |
| --- | --- | --- |
| `s3` | S3 or R2 bucket URL including the bucket | `S3_BUCKET_URL`, `S3_REGION`, `S3_KEY`, `S3_SECRET` |
| `github` | GitHub Releases, one folder per tag | `GITHUB_REPOSITORY` as owner/repo, optional `GITHUB_TOKEN` |
| `onedrive` | Microsoft Graph delegated files access | `ONEDRIVE_ROOT` folder **ID**, `ONEDRIVE_TOKEN` |
| `google` | Google Drive binary files and folders | `GOOGLE_ROOT` folder **ID**, `GOOGLE_TOKEN` |

```sh
npm ci
npm ci --prefix adapters
npm run test:adapters
npx wrangler deploy --config adapters/wrangler.toml --dry-run
```

After review deploy with the same command without `--dry-run`. Set each required secret with `npx wrangler secret put GITHUB_REPOSITORY --config adapters/wrangler.toml` using the corresponding name. Add a Pages service binding named `MOUNT_WORKER_CLOUD` to the Worker. Set [MOUNTS_KEY](../docs/mounts.md) and redeploy the drive. In Settings → External storage, choose Cloudflare Worker and the binding. Enter the profile and root `/`, test the connection, then save.

仅在需要时部署独立 Worker，禁用公开路由，通过 Service Binding 接入。敏感信息使用 Worker Secret。按[挂载说明](../docs/mounts.zh-CN.md)配置密钥和服务绑定，选择配置档 ID，先测试再保存。访问令牌由部署者在到期前轮换，不会自动刷新。更换凭据指向其他账号时先撤销旧分享。Google 原生文档、快捷方式、重名歧义项和 OneDrive 外部快捷方式不支持。GitHub 标签中的斜杠显示为 %2F。

## Build an adapter · 添加插件

Implement `list(segments, cursor)`, `stat(segments)` and `read(segments, headers)` as in [cloud.mjs](cloud.mjs). Register a factory in [worker.mjs](worker.mjs). [sdk.mjs](sdk.mjs) checks paths, restricts methods, limits pages to 200 children and strips provider-only fields. Keep credentials scoped to a fixed host, keep listing cursors opaque and never follow a redirect with the Authorization header. Add a fixture to [providers.test.mjs](providers.test.mjs). For a standalone service see the [minimal example](../examples/mount-worker/worker.js).

实现列目录、查元数据和读取接口，注册工厂并补充夹具测试。每页最多 200 个直接子项。不可把用户输入当上游主机，重定向下载时丢弃凭据。配置档只用于在部署者预先设定的来源中选择。
