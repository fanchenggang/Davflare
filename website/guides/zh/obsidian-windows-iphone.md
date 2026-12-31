# Windows 和 iPhone 如何用 WebDAV 同步 Obsidian

从 Windows 上的完整笔记库开始，用 Remotely Save 检查 iPhone 能否收到笔记和附件，再把手机上的修改传回电脑。

## 准备两个本地库

先分开备份。两边都有改动时，[先合并内容](../remotely-save-troubleshooting/#step-4)。Windows 选 OneDrive 目录以外的本地文件夹。iPhone 在 Obsidian 新建空库，关闭「存储到 iCloud」。同一目录只用[一种同步方式](https://obsidian.md/help/sync-notes)。

## 先从 Windows 上传

两端安装 [Remotely Save](../obsidian-remotely-save/#step-2)。电脑端选 WebDAV，填写以 `/webdav/` 结尾的 HTTPS 地址。远端基文件夹用新目录，例如 `TripTest`，网址里不要再加目录名。

新建 `Check.md`，写入 `PC-1`，插入 `map.png`。手动同步。插件未加密时，在网盘检查 `TripTest/Check.md`。启用加密时，查看同步日志并核对两端加密设置一致。

## 用手机改一行，再回电脑核对

iPhone 填相同账号、网址和基文件夹。保持 Obsidian 在前台直到手动同步完成。打开图片，在笔记末尾加上 `Phone-2`，再次同步。电脑同步后应能看到两行内容，再继续编辑。

如果手机仍是空库，先暂停，按[远端路径排查步骤](../remotely-save-troubleshooting/)检查。完整副本在 iPhone 时，反过来先从手机上传。
