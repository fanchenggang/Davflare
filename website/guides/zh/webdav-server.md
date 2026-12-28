# rclone 配置 WebDAV 与文件读写验证

在已有的 Davflare 网盘上启用 WebDAV，用 rclone 读写一份测试文件。使用 Workers 和 R2 时无需另外维护一台服务器。

## 确认服务地址

还没有网盘时，先[部署 Workers 和 R2](../deploy-cloudflare-workers/)。进入设置开启 WebDAV，从网盘的 WebDAV 面板复制完整地址。示例为 `https://drive.example.com/webdav/`，请保留末尾的斜杠。客户端使用部署时的用户名和密码。

## 添加 rclone 远端

运行 `rclone config`，选择新建远端，命名为 `davflare`。存储类型填 `webdav`，服务商选 `other`。在交互提示中输入地址、用户名和密码，保存配置。保护好本地配置文件。

## 测试读写

在空目录里执行以下命令，先确认远端没有同名文件。上传后在网页版检查文件内容。

```sh
rclone lsf davflare:
printf 'Davflare WebDAV test' > davflare-check.txt
rclone copyto davflare-check.txt davflare:davflare-check.txt
rclone cat davflare:davflare-check.txt
```

## 识别常见错误

`401` 时核对凭据，`404` 时确认功能开关和路径。`413` 表示请求体过大，单个文件达到 100 MB 时请改用网页版分片上传。若收到 `507`，检查存储容量和未完成的上传。

## 核对回读结果

上面的命令适用于 POSIX Shell。`rclone cat` 应输出 `Davflare WebDAV test`。能列出文件但正文不符时，先核对远端目录，暂停写入。[客户端实测表](https://github.com/fanchenggang/Davflare/blob/main/docs/webdav-clients.zh-CN.md)记录了 rclone 1.75.2 在本地实例读写中文文件名和 1 MiB 二进制文件的结果。挂载网络盘需要另行验证。
