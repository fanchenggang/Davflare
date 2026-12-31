# Obsidian 免费同步方案对比，怎么选 iCloud、WebDAV 和官方同步

先看设备组合、历史版本和已有存储空间。只换一次电脑、长期跨平台同步和自建同步服务，各有适合的做法。

## 只换一次电脑吗？

如果只想换机，可以[一次迁移整个笔记库](../obsidian-remotely-save/#step-7)。连同隐藏设置目录和附件一起复制，在新设备打开副本，确认内部链接能跳转，再停用旧设备。

## 哪些设备要编辑笔记？

- **Mac 和 iPhone** — 可利用现有的 [iCloud 云盘](https://obsidian.md/help/sync-notes)额度，把库放进 iCloud 云盘的 Obsidian 文件夹。Obsidian 提醒，Windows 上的 iCloud 可能造成重复文件或文件损坏。

- **跨平台使用** — 付费的 [Obsidian Sync](https://obsidian.md/sync) 提供版本历史和端到端加密，适合需要在应用内恢复旧版笔记的用户。

- **自己管理存储** — [Remotely Save 搭配 WebDAV](../obsidian-remotely-save/) 需要安装社区插件，自行维护服务、访问权限和备份。也可以直接看 [Windows 与 iPhone 同步步骤](../obsidian-windows-iphone/)。

## WebDAV 什么时候不需要额外付费？

已有 WebDAV 账号可能就够用。以 R2 标准存储为例，5 GB 笔记、每月 3 万次 A 类请求和 15 万次 B 类请求，在其他桶未占用额度时都在免费范围内。在 [R2 计算器](../r2-storage-costs/)选择「Obsidian 同步」，再加上其他桶的用量。域名和托管费用另计。

## 先试一次恢复

在测试库放一篇笔记和一张图。同步后单独备份，再修改笔记。把旧版还原到另一个文件夹，确认图片能打开，再迁移主库。同一目录只使用一种同步方式，并保留[独立备份](https://obsidian.md/help/backup)。
