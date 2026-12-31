# 用 Cloudflare R2 和 Workers 搭建个人网盘

文件存入私有 R2 桶，由 Davflare 管理登录和分享。用一份测试文件走完上传、限时分享、撤销访问和回收站恢复。

## 准备私有存储桶

登录 [Cloudflare 控制台](https://dash.cloudflare.com/)，开通 R2。首次部署建议使用独立空桶，保留私有访问设置。分享文件时由 Davflare 检查提取码和有效期，无需开放整个桶。存储与请求可能产生费用。

[R2 费用计算器](../r2-storage-costs/) · [R2 与 S3 费用对比](../r2-vs-s3/)

## 连接 GitHub 并部署

1. 点击[部署到 Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)，按提示连接 GitHub，确认 Worker 名称。
2. 创建或选择 R2 桶。绑定名必须是 `BUCKET`，桶名可以自己取。
3. 添加两个密钥。`WEBDAV_USERNAME` 是管理员用户名，`WEBDAV_PASSWORD` 是你生成的独立强密码。网页登录和 WebDAV 共用这组凭据。
4. 核对构建命令 `npm run build` 和部署命令 `npm run deploy`。如果向导里没有密钥输入框，在 Worker 的 **Settings → Variables and Secrets** 补齐两个 Secret 后重新部署。

## 检查网盘连接

用分配的 `workers.dev` 地址登录，访问 `/#/setup`。确认 R2 读写自检通过。需要挂载网盘时，启用 WebDAV 并在此核对检查结果。

![Davflare 网盘中的目录、预览和搜索](../../../drive-home.png)

## 用两个文件夹试用个人网盘

以后从 Worker 的 HTTPS 地址登录网盘。R2 桶负责存放文件，Davflare 管理登录、文件夹和分享。保持桶的公开地址关闭，不要把管理员密码发给收件人。

1. 新建 `Private` 和 `Exchange` 两个文件夹。在电脑上创建 `test.txt`，写入 `Hello R2`。上传到 `Exchange`，改名为 `check.txt`，刷新页面后搜索并下载，核对内容。
2. 在 `Private` 另放一份测试文件。只分享 `Exchange`，设置提取码和 1 天有效期。在无痕窗口先输错一次，再输入正确的提取码。确认能看到 `check.txt`，看不到 `Private` 里的文件。
3. 撤销分享，用新的无痕窗口打开原链接，确认无法再访问。撤销链接无法收回对方已下载的副本。

## 从回收站恢复，再接入电脑

把 `check.txt` 移到回收站，进入回收站选择恢复。回到 `Exchange` 下载，确认正文仍是 `Hello R2`。回收站也占空间，批量迁移前请单独保留一份备份。

若想在资源管理器或访达中使用网盘，启用 WebDAV，复制以 `/webdav/` 结尾的地址。[先只读挂载](../webdav-mount/)，确认能看到相同的文件夹。遇到 401 或 404 时[检查账号和路径](../webdav-errors/)。

在「设置 → 存储容量」中设置上限，给进行中的上传留出余量。容量上限无法限制请求费和 Workers 费用，导入前先[估算 R2 月用量](../r2-storage-costs/)。

## 自检失败时检查什么

登录失败时检查密钥所在的环境以及最新一次部署。存储检查失败时核对绑定名和桶名，避免误连其他实例。迁移已有 Pages 项目前先备份，参阅[迁移步骤](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.zh-CN.md)。
