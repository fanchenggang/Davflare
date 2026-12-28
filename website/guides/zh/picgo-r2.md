# 用 Cloudflare R2 和 PicGo 搭建 Markdown 图床

将截图上传到自己的 Davflare 网盘，获取可直接插入博客或笔记的公开图片链接。

## 绑定图片域名

给网盘所在的 Worker 添加第二个域名，例如 `images.example.com`。把 `SITES_HOST` 设为这个主机名，省略协议和路径，重新部署。网盘继续使用 `drive.example.com`。两个域名必须分开，否则会影响网盘访问。

## 测试网页上传

在设置中开启图床，粘贴一张可以公开的截图。复制生成的 Markdown，在无痕窗口打开其中的图片地址，应能看到图片。任何拿到链接的人都可以访问，请先遮盖私人信息。

## 配置 PicGo

1. 在 Davflare 开启 API Key，为 PicGo 创建专用密钥。
2. 下载并解压 [Davflare 源码](https://github.com/fanchenggang/Davflare)。在 PicGo 的插件设置中选择「导入本地插件」，选择 `picgo-plugin-davflare` 文件夹。
3. 设置 Site URL 为网盘地址 `https://drive.example.com`，填入密钥，将当前图床切换到 Davflare。

## 上传成功却打不开

上传请求发往网盘的 `/api/images`，生成的链接形如 `https://images.example.com/i/{id}`。如果前者失败，检查密钥和图床开关。如果后者返回 404，检查图片域名是否绑定到同一个 Worker，且与 `SITES_HOST` 一致。

## 在 Markdown 里检查外链

把返回的图片链接粘到新笔记，在另一台设备预览。本地路径只在原设备有效。无痕窗口能打开图片、编辑器却不显示时，检查编辑器是否限制加载外部图片。
