# Davflare 开放接口

[English](API.md) | [中文](API.zh-CN.md)

← [README](../README.zh-CN.md)

**外部助手**　参阅[双范围密钥、智能确认和混合调度](AI-actions.zh-CN.md)。MCP 的 `workspace`、CLI 的 `davflare action` 和 `POST /api/actions` 共享操作目录。下方传统接口取决于密钥权限和服务端版本。

在网页端创建密钥：资源管理栏「API」，或账号菜单「开放接口」。完整密钥只展示一次，服务端仅保存 SHA-256 哈希。鉴权方式为 `Authorization: Bearer <apiKey>` 或 `X-Api-Key: <apiKey>`（不走网页会话）。通过已登录会话调用 `GET` / `POST` / `DELETE` `/api/keys` 管理密钥。API 设置页也有使用说明。

若 **API Key** 功能开关关闭，Bearer / `X-Api-Key` 调用返回 **401**。网页会话（Basic）接口不受影响。**MCP 依赖 API Key**：MCP 开关或 API Key 开关任一关闭时，`POST /mcp` 返回 **404**。

拥有者功能开关存在 R2（`_$flaredrive$/config.json`）。`GET /api/config`（会话）返回 `username`、`publicRead`、`sitesHost` 以及 `webdav` / `mcp` / `apiKey` / `sites` / `imageHost`（默认全部 **true**）。`PATCH /api/config` 提交这些布尔字段，**仅允许 Basic 会话** —— 带 `Bearer` 或 `X-Api-Key` 返回 **403**。

`GET /api/setup`（仅 Basic 会话）跑部署后检查清单（R2、WebDAV PROPFIND、功能开关、`SITES_HOST`、MCP `tools/list`），供 `#/setup` 使用。见 [deploy.zh-CN.md](./deploy.zh-CN.md)。

内部 `_$flaredrive$/` 路径会被拒绝。单次操作覆盖超过 1000 个对象会返回 **400**，需要分批处理。

### 网盘赞助徽章

升级服务端和浏览器扩展后，以网盘拥有者身份打开「赞助作者」，输入 Sponsor Key 并选择「激活网盘徽章」。旧版浏览器保存的密钥不会自动上传，首次共享需要重新输入一次。连接同一网盘的客户端在打开、切回前台或恢复联网时刷新徽章，离线时只能查看缓存状态。移除徽章会影响所有连接该网盘的客户端。扩展的本地模式和独立 WebDAV 模式继续使用浏览器本地徽章。

仅在可信网盘激活。服务端验证签名后，将完整密钥和激活时间保存到私有 R2 对象 `_$flaredrive$/sponsor.json`。有权直接读取该对象的存储管理员能看到密钥。只有拥有者会话或 Basic 凭据可访问 `/api/sponsor`。`GET` 查询状态，`PUT` 提交 `{"sponsorKey":"DFSP1.…"}`，`DELETE` 移除记录。写入和删除需要请求头 `X-Davflare-UI: 1`。成功响应只包含布尔字段 `active`。

### 上传

默认 `POST /api/upload` 遇到重名会自动改名（`name (2).ext`）。加上 `?overwrite=1`（或 `true`）则按相同路径 + 文件名覆盖写入。

```bash
# multipart
curl -X POST "https://<your-domain.com>/api/upload?path=folder/" \
  -H "Authorization: Bearer <apiKey>" \
  -F "file=@photo.jpg"

# also accepts X-Api-Key, or a raw body with X-File-Name
curl -X POST "https://<your-domain.com>/api/upload?path=docs/" \
  -H "X-Api-Key: <apiKey>" \
  -H "X-File-Name: notes.txt" \
  --data-binary @notes.txt

# overwrite upload
curl -X POST "https://<your-domain.com>/api/upload?path=folder/&overwrite=1" \
  -H "Authorization: Bearer <apiKey>" \
  -F "file=@photo.jpg"
```

单次请求上传上限约 100 MB（超出返回 **HTTP 413**）。更大的文件请使用三步分片 API：

```bash
# 1) create
curl -X POST "https://<your-domain.com>/api/upload?uploads&path=folder/big.bin" \
  -H "Authorization: Bearer <apiKey>"
# → 201 { key, uploadId }

# 2) upload each part (≤100MB per request, partNumber 1..10000)
curl -X PUT "https://<your-domain.com>/api/upload?path=folder/big.bin&uploadId=<id>&partNumber=1" \
  -H "Authorization: Bearer <apiKey>" \
  --data-binary @part1.bin
# → 200 { partNumber, etag }

# 3) complete with the collected parts (order matters)
curl -X POST "https://<your-domain.com>/api/upload?path=folder/big.bin&uploadId=<id>" \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"parts":[{"partNumber":1,"etag":"..."},{"partNumber":2,"etag":"..."}]}'

# abort an unfinished upload
curl -X DELETE "https://<your-domain.com>/api/upload?path=folder/big.bin&uploadId=<id>" \
  -H "Authorization: Bearer <apiKey>"
```

### 列出、下载、创建目录

同一把密钥可以列出文件夹并逐个下载文件。单文件仍用 `/api/download`。要把目录打成 zip **且不**创建公开分享链接，用已鉴权的 `/api/archive`（或 MCP `zip` 工具）。需要外链时目录分享照旧可用。

```bash
# Depth-1 list (empty path = root). Does not recurse.
curl "https://<your-domain.com>/api/list?path=folder/" \
  -H "Authorization: Bearer <apiKey>"

# download each item where isDir is false
curl -L "https://<your-domain.com>/api/download?path=folder/notes.txt" \
  -H "Authorization: Bearer <apiKey>" \
  -o notes.txt

# also accepts X-Api-Key
curl -L "https://<your-domain.com>/api/download?path=folder/notes.txt" \
  -H "X-Api-Key: <apiKey>" \
  -o notes.txt

# 把目录（或单文件）打成 zip 流式下载；无公开分享链接
curl -L "https://<your-domain.com>/api/archive?path=folder/" \
  -H "Authorization: Bearer <apiKey>" \
  -o folder.zip

# 多选打包（与网页多选下载同一 body）；Basic 会话或 API Key
curl -X POST "https://<your-domain.com>/api/archive" \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"keys":["folder/a.txt","folder/sub/"]}' \
  -o archive.zip
```

`GET /api/list` 只返回当前文件夹的 `{ items: [{ key, name, size, isDir, uploaded, etag }] }`。文件始终包含数值 `size`、ISO `uploaded`（以及别名 `updated`）和 R2 `etag`。前缀分隔出来的文件夹为 `isDir: true`、`size: 0`、`uploaded: null`（未知；不会伪造 mtime）。嵌套目录：再用该项的 `key` 调用一次 `/api/list`。若 `path` 指向文件，列表接口返回 **400** 并提示改用 `/api/download`。目录不存在：**404**。密钥无效或过期：**401**。大目录可加 `limit=1..1000`（以及上一页返回的 `cursor`）做分页 —— 还有下一页时响应会带 `nextCursor`。

`GET /api/download` 的 `path` 是对象 key。**HTTP 200** 会流式返回文件（`Content-Type` 来自 R2，否则为 `application/octet-stream`，`Content-Disposition: attachment`）。`path` 缺失/为空，或指向目录/前缀文件夹，返回 **400**；对象不存在 **404**；密钥无效或过期 **401**。内部 `_$flaredrive$/` 路径会被拒绝。

`GET /api/archive?path=` 把单个目录或文件打成 zip，鉴权与其它开放接口相同（Bearer / `X-Api-Key`，或网页 Basic 会话）。**HTTP 200** 流式返回 `application/zip`。目录键会剥掉文件夹前缀（与目录分享一致）。缺 path **400**；路径不存在 **404**；密钥无效或过期 **401**。内部 `_$flaredrive$/` 路径会被拒绝。`POST /api/archive` 传 `{ "keys": [...] }` 可多选打包（网页多选下载）；鉴权与内部路径规则相同。可选 `"base": "folder/"`（选中项所在文件夹）：条目路径改为相对该文件夹，zip 名为 `<文件夹名>.zip`；不传则保持完整路径、名为 `archive.zip`。zip 条目标记为 Unix 来源并使用 UTF-8 文件名（bit 11），Linux `unzip` 可正确显示中文名。条目时间为各对象的上传时间，以 Info-ZIP 扩展时间戳（`0x5455`，UTC）写入，`unzip` / `zipinfo` / 7-Zip / macOS 会按本地时区显示；旧式 DOS 时间字段按 UTC 写入（不识别 `0x5455` 的工具，如 Windows 资源管理器，会显示 UTC 时间）。

脚本创建文件夹（父目录会自动创建）：

```bash
# JSON body or ?path= both work. 201 created / 200 already exists / 409 same-name file
curl -X POST "https://<your-domain.com>/api/mkdir" \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"path":"folder/sub"}'
```

### 备份、重命名、删除

```bash
# conflict backup: rename remote to name.conflict-YYYYMMDDTHHMMSS.ext (UTC)
curl -X POST "https://<your-domain.com>/api/backup?path=folder/notes.txt" \
  -H "Authorization: Bearer <apiKey>"

# rename (409 if `to` exists unless overwrite=1; directories move recursively, no overwrite)
curl -X POST "https://<your-domain.com>/api/rename" \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"from":"folder/old.txt","to":"folder/new.txt"}'

# delete a file only
curl -X DELETE "https://<your-domain.com>/api/delete?path=folder/notes.txt" \
  -H "Authorization: Bearer <apiKey>"

# soft delete (goes to the recycle bin, restorable; works for directories too)
curl -X DELETE "https://<your-domain.com>/api/delete?path=folder/notes.txt&soft=1" \
  -H "Authorization: Bearer <apiKey>"

# delete a whole directory recursively (≤1000 objects per call)
curl -X DELETE "https://<your-domain.com>/api/delete?path=folder/sub" \
  -H "Authorization: Bearer <apiKey>"
```

`/api/rename` 和 `/api/delete` 也支持目录 —— 重命名会移动整棵子树，删除会递归移除（默认硬删除，除非带 `soft=1`）。对目录调用 `/api/backup` 会把整棵子树重命名为 `name.conflict-<UTCstamp>`。单次操作覆盖超过 1000 个对象会返回 **400**，需要分批处理。

### 分享

`POST /api/shares` 也接受文件夹 key，带不带尾斜杠均可（`"文件夹"` 与 `"文件夹/"` 指向同一目标，与 `/api/archive` 一致）。与文件分享一致，直接打开链接显示落地页（标注「文件夹（zip 下载）」）；点页面上的下载按钮，或直接请求 `GET /share/<token>?download=1`，会把整棵子树以 zip 流式下载（以该文件夹为根；提取码和过期时间照常生效）。分享管理（GET/POST/DELETE /api/shares）同时接受网页会话（Basic）和 API key。

`GET /share/<token>`（无需鉴权）默认返回**服务端渲染的落地页**（`prefers-color-scheme` 亮暗双套，语言跟随 `Accept-Language`）：文件名、类型、大小、分享时间；图片/音视频/PDF 以及非 plain 的 `text/*` 用零脚本预览（`<img>` / `<video>` / `<audio>` / `<iframe>`）；**`text/plain` 改为等宽 `<pre>` 预览 + 一键复制**（截断上限约 512 KiB，完整内容请 `?download=1`），下载按钮仍指向 `?download=1`。网页「文本快传」即：写入 `.txt` 再 `POST /api/shares`，不新增接口。同一 URL 上的查询参数：

- `?download=1` —— 原始字节 + `Content-Disposition: attachment`（ASCII `filename=` 回退 + UTF-8 `filename*`，`curl -OJ` 按文件名保存而不是 token；文件夹名为 `<文件夹名>.zip`）。**以前直接从分享链接下载的脚本必须改用这个参数** —— 文件和文件夹都一样（文件夹返回 `application/zip`；文件夹没有预览，`?raw=1` 同样返回 zip）。
- `?raw=1` —— 原始字节内联返回（`Content-Disposition: inline`），仅对可预览类型（图片/音视频/PDF/文本）；其他类型仍是附件下载。响应保留既有安全加固 —— `Content-Security-Policy: sandbox`、`X-Content-Type-Options: nosniff` —— 并支持 `Range`（视频拖动/断点续传）。

提取码门禁不变，对落地页与两个参数同样生效：旧式 `?code=` 查询参数继续可用，表单 POST 成功后种下 Path 限定的 `HttpOnly` cookie，落地页上渲染的链接会继承 `?code=`，旧式链接的预览同样能过门禁。过期 → **410**，撤销/不存在 → **404**，提取码错误 → **403** 表单。

### 文件收集链接（匿名上传）

文件收集链接让拿到链接的任何人往**一个文件夹**上传文件，但看不到、列不出、也下载不了里面的任何东西。它是独立的只写令牌：记录在 `_$flaredrive$/collects/<token>.json`（分享在 `_$flaredrive$/shares/`），收集令牌在 `/share/…` 上无效，分享令牌在 `/collect/…` 上也无效。

管理端（Basic 会话或 API key，与分享相同）：

```bash
# 创建（文件夹须存在，且不在 sites/ 或内部目录下；文件夹路径 ≤ 774 字节 UTF-8）。有效期默认且最长 168 小时（7 天）
curl -X POST "https://<your-domain.com>/api/collects" \
  -H "Authorization: Bearer <apiKey>" -H "Content-Type: application/json" \
  -d '{"folder":"inbox/作业","expiresInHours":72,"note":"请上传本周作业"}'
# → 201 { token, url: "https://<your-domain.com>/collect/<token>", status, usage, limits, ... }

curl "https://<your-domain.com>/api/collects" -H "Authorization: Bearer <apiKey>"             # 列表
curl -X PATCH "https://<your-domain.com>/api/collects?token=<token>" \
  -H "Authorization: Bearer <apiKey>" -H "Content-Type: application/json" -d '{"disabled":true}'  # 停用（不可恢复）
curl -X DELETE "https://<your-domain.com>/api/collects?token=<token>" -H "Authorization: Bearer <apiKey>"  # 删除链接（已收到的文件保留）
```

停用或删除链接会中止它所有进行中的上传。

匿名端（无需登录，令牌即凭据）：`GET /collect/<token>` 返回上传页（只有一段负责分块的内联脚本，CSP nonce 放行）。页面调用：

| 端点 | 请求体 | 说明 |
| --- | --- | --- |
| `POST /collect/<token>/create` | `{ name, size, type }` | → `{ uploadId, partSize: 10485760, partCount }`。检查过期/停用、单文件 100 MiB、每链接 200 个文件与 2 GiB（含进行中的上传）、同时进行 ≤10 个（约 1 小时没有新分块、或开始超过 24 小时的上传不再占名额，并会被中止）、目标文件夹仍存在。 |
| `PUT /collect/<token>/part?uploadId=&partNumber=` | 原始字节 | 必须带 `Content-Length`（411）；超过 10 MiB → 413；除最后一块外每块必须正好 10 MiB，最后一块正好是余数。`uploadId` 必须由**本令牌**创建，否则 404。 |
| `POST /collect/<token>/complete` | `{ uploadId, parts }` | 按实际大小再查一次限额，然后以服务端选定的文件名直接存进目标文件夹。→ `{ ok, size, remainingFiles, remainingBytes }`（**不**返回最终文件名）。 |
| `POST /collect/<token>/abort` | `{ uploadId }` | → 204。过期/停用后也允许。 |

错误统一为 `{ "error": "<code>" }`（`not_found` 404，`expired`/`disabled`/`folder_gone` 410，`file_too_large`/`too_many_files`/`quota_exceeded`/`part_too_large` 413，`too_many_pending` 429，`busy` 503 …）。文件名会清洗（只取最后一段路径，去掉控制/双向/不可见字符和开头的点，`%XX` 转义与 Windows 保留字符替换成 `_`，最长 180 个字符 / 240 字节 UTF-8），且永不覆盖：`a.txt` → `a-2.txt` → `a-3.txt`。不在被动类型白名单（图片、音视频、PDF、纯文本、压缩包、Office）里的内容类型一律存成 `application/octet-stream`。

### 复制、stat、搜索

`POST /api/copy` 复制文件（to 已存在则 409，除非 overwrite=1；不支持目录）。`GET /api/stat?path=` 返回 kind / size / etag / uploaded / contentType。`GET /api/search?q=` 按文件名子串搜索（cursor 分页）。`GET /api/download` 会发 Accept-Ranges: bytes，并响应单个 Range 为 206。

### 静态站点 API

GET / POST / DELETE /api/sites 列站、切 SPA、删站。会话或 API key 均可。详见 [sites.zh-CN.md](./sites.zh-CN.md)。

### 功能开关与图床

```bash
# 仅会话
curl "https://<your-domain.com>/api/config" \
  -u "$WEBDAV_USERNAME:$WEBDAV_PASSWORD"

# PATCH 仅 Basic 会话 —— API Key 会被拒绝（403）
curl -X PATCH "https://<your-domain.com>/api/config" \
  -u "$WEBDAV_USERNAME:$WEBDAV_PASSWORD" \
  -H "Content-Type: application/json" \
  -d '{"webdav":false,"imageHost":true}'
```

图床（网页会话 **或** API Key，与 `/api/sites` 相同；公开字节在 `SITES_HOST` 上，不在网盘源）：

```bash
# 列表
curl "https://<your-domain.com>/api/images" -u "$WEBDAV_USERNAME:$WEBDAV_PASSWORD"

# 上传（原始 body + X-File-Name，或 multipart 字段 file）
curl -X POST "https://<your-domain.com>/api/images" \
  -u "$WEBDAV_USERNAME:$WEBDAV_PASSWORD" \
  -H "X-File-Name: shot.png" \
  --data-binary @shot.png

# 删除
curl -X DELETE "https://<your-domain.com>/api/images?id=<id>" \
  -u "$WEBDAV_USERNAME:$WEBDAV_PASSWORD"
```

公开地址：`https://<SITES_HOST>/i/{id}`。SVG 响应带 `Content-Disposition: attachment` 与 `X-Content-Type-Options: nosniff`。

Markdown 编辑器：设置页 **图床客户端** 可导出 ShareX `.sxcu` 与 Typora 一行 curl（占位符 `YOUR_API_KEY`）。PicGo / PicList：[`picgo-plugin-davflare`](../picgo-plugin-davflare/)。见 [sites.zh-CN.md](./sites.zh-CN.md#10-分钟把-r2-变成-markdown-图床)。

### 工作区和书签同步

以下接口仅限网盘拥有者的 Basic 或网页会话，纯 R2 部署即可使用。

- `GET /api/workspace` 返回 `marks`、`folders` 和 `version`。使用 `PUT /api/workspace` 提交完整数据和上次读取的版本，首次创建传 `null`。版本不匹配返回 409，请重新获取并合并。详见[同步与恢复](workspace.zh-CN.md#跨设备同步与恢复)。
- `GET /api/workspace?activity=1` 返回 `enabled` 和 `events`。设置 `AUDIT_LOG=1` 才会记录和返回最近的文件操作。
- 客户端在书签元数据响应中收到 `X-Davflare-Delta: 1` 后可使用 `POST /api/bookmark-delta`。请求携带库路径、两个 ETag 和每 32 条记录的摘要。版本未变时返回 `unchanged`，发生变更时返回文件夹、替换块、版本和校验摘要。无法验证时客户端按原有 WebDAV 流程读取文件对。

### MCP

`search` 默认按 `scope=files` 查找文件。`scope=all` 在第一页附带书签搜索结果，`library` 默认是 `bookmarks`。设置 `MCP_WORKSPACE=1` 并重新部署后，不受目录和操作策略限制的 MCP 密钥也可以通过 `all` 或 `marks` 搜索已同步的路径、标签和智能文件夹。关闭时 `all` 省略这些数据，`marks` 返回工具错误。游标只对文件分页。

同源 Streamable HTTP MCP：`POST /mcp`（JSON-RPC 2.0）。鉴权与其它开放接口相同（`Authorization: Bearer <apiKey>` 或 `X-Api-Key`；不走网页会话，无 OAuth）。**MCP 依赖 API Key 开关** —— API Key 关闭（或 MCP 关闭）时 `/mcp` 返回 **404**。密钥缺失或无效返回 **HTTP 401**。工具：`list`、`upload`、`download`、`zip`、`mkdir`、`delete`、`search`、`move`、`copy`、`stat`、`share_create`、`share_list`、`share_revoke`、`trash_list`、`trash_restore`、`trash_empty`、`sites_list`、`sites_config`、`sites_delete`、`pull`、`push`、`publish_site`、`image_upload`、`image_list`、`image_delete`、`bookmarks`（包装上方 Open API）。超过 1 MiB 的上传自动改走分块（上限 **25 MB**；再大返回工具错误，请用网页端或 davflare-cli）。下载超过 1 MiB 用 `part` / `partSize` 分页。`zip` 走 `/api/archive` 打包目录（base64；同样 1 MiB / `part` 分页；硬上限 25 MB —— 再大请用 curl 调 `/api/archive`）。`delete` 默认进回收站；`hard=true` 为永久删除。可用 `trash_list` / `trash_restore` 捞回；`trash_empty` 永久清空回收站。`sites_*` 管理 `sites/` 下的静态站；`upload` / `delete` 也可以直接操作 `sites/<slug>/`。`pull` 走 `agents/{global|agent|agent/project}/{skills|rules|mcp}/` 并返回分层文件（合并：project 覆盖 agent 覆盖 global）；大文件与 `download` 一样分页。`push` 写入该树（`mcp.json` 只能用 `${env:...}`，不要明文密钥）。`publish_site` 把网盘目录同步到 `sites/{slug}/`（同名覆盖，不删 SPA 配置；站点开关关闭时 404）。 `image_upload` / `image_list` / `image_delete` 包装 `/api/images`（公开地址 `https://<SITES_HOST>/i/{id}` 和 Markdown；上限 20 MB；图床开关关闭时 404）。

```bash
# initialize
curl -X POST "https://<your-domain.com>/mcp" \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{}}}'

# tools/list
curl -X POST "https://<your-domain.com>/mcp" \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
```

Cursor（`mcp.json`）：

```json
{
  "mcpServers": {
    "davflare": {
      "url": "https://<your-domain.com>/mcp",
      "headers": {
        "Authorization": "Bearer <apiKey>"
      }
    }
  }
}
```

### 对话里发限时分享

1. 让助手对某个文件/目录调用 `share_create`，并设 `expiresInHours=24`（可选 `extractCode`）。
2. 把返回的分享 `url`（路径 `/share/{token}`）转发出去即可 —— 打开是带下载按钮的落地页；要直接下载（如 `curl -OJ`）请在末尾加 `?download=1`（文件夹得到 zip）。
3. 用 `share_list` / `share_revoke`（传入 `token`）查看与撤销。

### 对话里把某目录打成 zip 拉回本地

1. 让助手对某个目录路径调用 `zip`（不必 `share_create`，无公开链接）。
2. 小包（≤ 1 MiB）以 base64 返回 —— 解码后存成 `.zip`。
3. 更大时传 `part=1`、`part=2`…（可选 `partSize`）拼接各片；或用 API Key curl `GET /api/archive?path=`。

### 对话里误删再捞回来

1. `delete` 默认进回收站（软删）。
2. 用 `trash_list` 查看 `trashKey` / `originalKey`。
3. 用 `trash_restore`（传入 `trashKey`）还原。
4. 或 `trash_empty` 永久清空回收站。

### 用 Cursor 试 MCP

网页试玩台：打开 `#/mcp`（`#/settings` 也有入口），粘贴 API Key，点「列出工具」（`tools/list`）与「试一下」（只读 `list` 根目录），两项通过后复制 Cursor `mcp.json`。桌面客户端不想粘贴明文密钥时，用设置页 → **接入 Claude / Cursor MCP**（环境变量占位；Cursor `mcp.json` + Claude Desktop `mcp-remote` 桥接）。仍走现有 `POST /mcp`，不新增接口。

1. `#/settings` 保持 **API Key**、**MCP**、**静态站点** 打开，创建一把密钥。
2. 粘贴到 Cursor 的 `mcp.json`（换成你的域名和密钥）——与上方 JSON 相同。
3. 打开本仓库 [`agents/examples/hello-site/`](../agents/examples/hello-site/)，让 Cursor 按 `SKILL.md` 做（只用现有 `publish_site`，可选 `image_upload`）。
4. 跑完得到 `https://sites.<你的域>/hello/`（你真实的 `SITES_HOST`）。没有别人能打开的公共演示站。

### Agent 目录

skills / rules / MCP 片段：`agents/{global|{agent}|{agent}/{project}}/{skills|rules|mcp}/`。v2 的 `pull` / `push` 会走这棵树（也可用网页端）。合并：project 覆盖 agent 覆盖 global。`mcp.json` 不要明文密钥。完整约定：[agents.zh-CN.md](./agents.zh-CN.md)。

### 双向同步示例

以本地为准；冲突时先备份远端。鉴权与上传相同（Bearer / `X-Api-Key`），不走网页会话。WebDAV 协议不变。

1. 用 `GET /api/list` 列出，比较本地 mtime/size/etag 与远端 `uploaded` / `size` / `etag`。
2. 仅本地新增/变更 → `POST /api/upload?overwrite=1`。
3. 仅远端新增/变更 → `GET /api/download`。
4. 两边都变 → `POST /api/backup?path=remoteKey`，再把本地内容覆盖上传到原文件名。
5. 可选的本地删除：`DELETE /api/delete`（除非客户端维护同步库，否则跳过）。远端多出来的文件：下载下来。

## 书签库

使用现有 API Key 向 `POST /api/bookmarks` 发送 JSON。MCP 工具 `bookmarks` 接受相同参数。CLI 使用 [davflare bookmarks 或 davflare bm](../cli/README.md#书签库)。这些入口与网页、浏览器扩展共用网盘中的 `bookmarks.html` 和 `bookmarks.json`。API Key 同时具有普通文件访问权限。

```bash
curl -fsS "$DAVFLARE_SERVER/api/bookmarks" \
  -H "Authorization: Bearer $DAVFLARE_KEY" -H 'Content-Type: application/json' \
  -d '{"action":"add","library":"bookmarks","folder":"开发工具","url":"https://example.org/guide#api","tags":["API"],"note":"接口说明"}'
```

`library` 是库所在的网盘目录，默认 `bookmarks`。`folder` 是库内目录，空字符串代表未分类。成功响应包含 `library` 和 `version`。读后再写时传回 `version`，防止覆盖其他客户端的修改。

| action | 参数和结果 |
| --- | --- |
| `list`、`search`、`trash` | `search` 必填 `query`，匹配标题、网址、目录、备注和标签。可用 `folder`、`tag` 精确筛选。返回 `items`、`total`、`nextOffset`。用 `offset` 和 `limit` 翻页，每页默认 100 条，最多 1000 条。 |
| `get`、`update` | 按 `id` 读取或修改，返回 `item`。修改可指定 `url`、`title`、`folder`、`note`、`tags`。传入的标签数组替换原标签。 |
| `add` | 必填 HTTP(S) `url`，其他字段同修改。返回 `item` 和 `status`，取值为 `added`、`merged`、`unchanged` 或 `restored`。 |
| `folders`、`folder-add`、`folder-rename`、`folder-delete` | 列出目录，或用 `folder` 指定目录。重命名另传 `to`。删除目录时将其及子目录内的书签移至未分类。 |
| `move`、`tag`、`pin`、`unpin`、`delete`、`restore` | 传入 `id` 或非空 `ids` 数组。移动用 `folder`，标签增减用 `tags`、`removeTags` 数组。删除进入书签回收站。 |
| `purge`、`empty-trash` | 永久删除指定回收站条目（`id` 或 `ids`）或清空整个书签回收站。必须显式传入布尔值 `confirm: true`。 |
| `duplicates`、`dedupe` | 分页查询重复组或全库合并。合并返回组数 `merged`、移入回收站的 ID 列表 `removed`、超过 32 个标签而跳过的组的保留项 ID 列表 `failed`。 |
| `import`、`export` | 导入 `content` 文本，支持浏览器 HTML、Davflare JSON、HamHome JSON，返回 `total/added/merged/skipped/failed`。导出返回 `content`，`format` 默认 `html`，仅含有效书签。`json` 还包含回收站。 |

比较网址时忽略已知跟踪参数，保留 `#` 后的内容和业务参数。重复收藏及导入保留已有标题和目录，合并标签和备注。全库去重保留最早的书签，副本移入回收站。单条重新收藏会恢复已删除的网址，批量导入会跳过它。完整 JSON 的导入同样执行合并。

遇到版本冲突（409）请重新读取并核对变更。若收到 `partial: true`，HTML 已写入，JSON 保存失败。先保留两个文件，核对数据并从同一份备份恢复两者。版本不匹配时服务会拒绝继续读写，避免覆盖标签和回收站记录。
