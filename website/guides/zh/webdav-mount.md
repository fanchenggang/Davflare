# Windows 和 macOS 用 rclone 挂载 WebDAV 网盘

让资源管理器或访达显示网盘文件。先用只读模式挂载，避免试用时改动远端内容。

## 验证远端

先[配置 rclone](../webdav-server/)，用 `rclone lsf davflare:` 确认目录可读。若失败，先[排查连接错误](../webdav-errors/)，再安装文件系统驱动。

## Windows 与 WinFsp

按 [rclone 挂载指南](https://rclone.org/commands/rclone_mount/)安装 WinFsp，选择空闲盘符。在与资源管理器相同的用户会话中执行。

```powershell
rclone mount davflare: X: --read-only
```

## macOS 与 macFUSE

使用支持挂载的 rclone 和 macFUSE。在终端新建空目录。如果目录已经存在，请把两处目录名换成未使用的名称。

```sh
mkdir "$HOME/Davflare-test" &&
  rclone mount davflare: "$HOME/Davflare-test" --read-only
```

## 核对并断开

保持终端打开。在资源管理器或访达中打开一个小文件，与网页版比对。关闭文件，回到终端按 Ctrl+C。挂载应消失，网页版仍能访问原文件。
