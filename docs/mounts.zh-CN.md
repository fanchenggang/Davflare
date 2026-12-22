# 外部存储只读挂载

[English](mounts.md) · [挂载与分享使用指南](mounts-guide.zh-CN.md) · [部署](deploy.zh-CN.md)

**仅使用 R2 时无需改配置或迁移数据。** 保持 `MOUNTS_KEY` 未设置，网页就不会显示外部存储入口，也不会请求挂载配置或目录。原有 R2 分享和 ZIP 下载继续使用原来流程。

## 添加网盘

1. 用 `openssl rand -base64 32` 等方式生成 32 个随机字节的 Base64 编码，单独备份。在 Pages 中将其保存为加密变量 `MOUNTS_KEY`，重新部署。预览和生产环境建议分开使用密钥和桶。
2. 用管理员账号登录网页，打开「设置 → 外部存储 → 添加存储」。填写名称、WebDAV 最终 HTTPS 地址、只读账号、应用密码和相对服务地址的根目录。例如地址填 `https://dav.example.org/webdav`，根目录填 `/releases`。仅连接受信任、可从公网访问的服务。地址不能含登录信息或查询参数，服务需支持 Basic 认证、Depth 为 0 和 1 的 PROPFIND 及 GET，不跟随重定向。
3. 点击「测试连接」，保存后进入「外部存储」。同一插件可添加多个挂载。每页最多显示 200 项。WebDAV 每次翻页仍需读取上游完整目录，响应上限 4 MiB，超限时请拆分目录。
4. 在文件或文件夹旁点击分享，可设提取码和有效期。在「分享 → 外部分享」复制或撤销链接。访客可以逐级浏览、预览支持的媒体或文本并下载单个文件。分段读取取决于上游支持。外部目录不提供 ZIP 下载。

**分享跟随路径。** 同路径替换后的文件、目录及子目录中新加入的内容都会在下次访问时可见。删除或改变目标类型后链接不可用，同路径恢复原类型后可能重新可用。停用挂载会暂停分享。更换根目录、服务地址、凭据、绑定或配置档会使原链接失效。移除挂载不会删除源文件。若要在上游更换账号归属或重新分配 Worker 配置档，请先撤销分享。

仅网页管理员可管理挂载和分享。外部文件不支持写入、同步、搜索，也不会通过 Davflare 的 WebDAV、API Key、CLI 或 MCP 暴露。文件流经 Pages，R2 仅保存 `_$flaredrive$/mounts.json` 和 `_$flaredrive$/mount-shares/` 下的配置和授权记录。请保护该内部前缀。名称、路径和服务地址属于元数据，WebDAV 用户名和密码使用 AES-GCM 加密，设置接口不会回传凭据。

轮换密钥时把旧值放到 `MOUNTS_PREVIOUS_KEY`，将新值放到 `MOUNTS_KEY`，重新部署。逐个编辑所有 WebDAV 挂载，账号和密码都留空并保存，再移除旧密钥并重新部署，最后测试连接。若两个密钥都丢失，需要重新输入凭据。移除功能密钥会关闭管理入口和外部分享，桶内记录保留。

## 通过 Service Binding 接入插件

将插件部署为独立 Worker，关闭公开路由。在 Pages 添加名称符合 `MOUNT_WORKER_[A-Z0-9_]+` 的服务绑定。设置中选择绑定并填写不含密钥的配置档 ID。第三方凭据保存在插件 Worker 中。[示例](../examples/mount-worker/worker.js) 使用配置档 `demo` 和根目录 `/`，提供静态测试数据。

Davflare 通过绑定发送 GET，查询参数包括 `profile` 和 `path`。路径包含挂载根目录，按斜杠分隔，无前导斜杠。插件应拒绝未配置的档案并校验目录边界。路径不存在返回 404，授权失败返回 401 或 403，限流返回 429。不要返回重定向。

| 接口 | 响应 |
| --- | --- |
| `/v1/stat` | JSON 对象包含单段名称 `name`、布尔值 `isDir`、字节数或 null 的 `size` 及 `contentType`。根目录也要提供显示名称。 |
| `/v1/list` | 返回直接子项 `{ "items": [...], "nextCursor": "..." }`。每页最多 200 项、4 MiB。接受可选参数 `cursor`，末页省略 `nextCursor`。 |
| `/v1/content` | 返回 200 和文件流。可选支持 Range 和 If-Range，部分响应返回 206 和 Content-Range，超出范围返回 416。 |

## 本地联调

使用空的本地 R2 存储。在仓库根目录分别打开三个终端执行以下命令。保持示例 Worker 运行，后两个终端使用相同的临时密码。

```sh
npx wrangler dev --config examples/mount-worker/wrangler.toml --port 8875 --inspector-port 9235
```

```sh
npm run build
npx wrangler pages dev build --port 8876 --inspector-port 9236 \
  --binding WEBDAV_USERNAME=admin --binding WEBDAV_PASSWORD=local-test \
  --binding MOUNTS_KEY="$(openssl rand -base64 32)" \
  --service MOUNT_WORKER_EXAMPLE=davflare-readonly-example \
  --persist-to .wrangler/test-mounts
```

```sh
WEBDAV_PASS=local-test node scripts/mounts-e2e.mjs
```
