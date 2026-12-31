# 用 Cloudflare Workers 和 R2 自建网盘

从空存储桶开始部署 Davflare，配置登录凭据，再用一份测试文件验证上传、分享和 WebDAV。

## 准备私有存储桶

登录 [Cloudflare 控制台](https://dash.cloudflare.com/)，开通 R2。首次部署建议使用独立空桶，保留私有访问设置。分享文件时由 Davflare 检查提取码和有效期，无需开放整个桶。存储与请求可能产生费用。

[R2 费用计算器](../r2-storage-costs/)

## 连接 GitHub 并部署

1. 点击[部署到 Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)，按提示连接 GitHub，确认 Worker 名称。
2. 创建或选择 R2 桶。绑定名必须是 `BUCKET`，桶名可以自己取。
3. 添加两个密钥。`WEBDAV_USERNAME` 是管理员用户名，`WEBDAV_PASSWORD` 是你生成的独立强密码。网页登录和 WebDAV 共用这组凭据。
4. 核对构建命令 `npm run build` 和部署命令 `npm run deploy`。如果向导里没有密钥输入框，在 Worker 的 **Settings → Variables and Secrets** 补齐两个 Secret 后重新部署。

## 验证上传和分享

打开分配的 `workers.dev` 地址，登录后访问 `/#/setup`。确认 R2 读写和 WebDAV 自检通过，再上传一份无敏感内容的文件。刷新后下载，核对内容。

![Davflare 网盘中的目录、预览和搜索](../../../drive-home.png)

选中文件夹，创建带提取码和有效期的分享链接。在无痕窗口打开，检查对方能看到的范围。完成测试后撤销链接。

## 自检失败时检查什么

登录失败时检查密钥所在的环境以及最新一次部署。存储检查失败时核对绑定名和桶名，避免误连其他实例。迁移已有 Pages 项目前先备份，参阅[迁移步骤](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.zh-CN.md)。

## 导入真实文件前

上传一个小文本文件，改名后下载并核对正文。新开无痕窗口再次访问已撤销的分享，若仍能访问，先核对撤销的是哪条链接。批量导入前确认 [R2 用量与容量限制](../r2-storage-costs/)。
