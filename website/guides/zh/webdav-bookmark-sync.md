# 用 WebDAV 在 Chrome 和 Edge 之间同步书签库

用 Davflare 扩展在两台电脑之间同步收藏、标签和备注。已有兼容的 WebDAV 账号也可以直接使用。

## 安装扩展

从[发布页](https://github.com/fanchenggang/Davflare/releases/latest)下载 `davflare-extension.zip` 并解压。在 Chrome 打开 `chrome://extensions/`，开启开发者模式，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。希望打开新标签页就显示书签库时，选择 `davflare-bookmark-newtab.zip`。

## 选择连接方式

- **Davflare 实例**。填写网盘根地址，如 `https://drive.example.com`，再输入 WebDAV 用户名和密码。
- **独立 WebDAV**。填写服务商提供的完整 HTTPS 根地址，扩展不会自动追加 `/webdav/`。服务端需支持 Basic 认证、MKCOL、ETag 和条件写入。

在两台设备上选择同一账号和书签目录，默认目录为 `bookmarks`。按提示授权访问目标站点。本地体验模式只在当前浏览器保存数据。

![Davflare 书签库中的分类和标签](../../../bookmark-library.png)

## 验证同步

在第一台电脑按 `Alt+Shift+S` 收藏一个公开网页，加上「同步测试」标签。打开另一台电脑的扩展书签库，按 `Alt+Shift+F` 搜索标题。编辑备注后回到第一台刷新核对。

## 处理离线和冲突

同步的是扩展书签库。要带入 Chrome 原有书签，请先导出备份，再使用导入功能。断网时先检查「离线收藏」，若提示编辑冲突，重新加载远端版本，核对本地草稿后再保存。

## 在 Edge 连接同一个书签库

打开 `edge://extensions/`，启用开发人员模式，加载解压后的目录。先在 Chrome 收藏一条链接，等上传完成，再打开 Edge 的扩展书签库。如果列表为空，先核对连接方式、站点授权和目录，暂缓导入备份。请在扩展中验证，浏览器原生收藏夹不会自动更新。
