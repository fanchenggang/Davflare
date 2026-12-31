# Obsidian 免費同步方案比較，如何選擇 iCloud、WebDAV 或官方同步

依裝置組合、版本還原需求和現有儲存空間，選擇一次搬移、長期跨平台同步或自架服務。

## 只是換電腦嗎？

只換一次裝置時，可以[搬移整個筆記庫](../obsidian-remotely-save/#step-7)。一併複製隱藏的設定資料夾與附件。用新裝置開啟副本，確認內部連結可用，再停用舊裝置。

## 哪些裝置需要編輯筆記？

- **Mac 與 iPhone** — 可使用現有的 [iCloud 雲碟](https://obsidian.md/help/sync-notes)額度，將筆記庫放在 iCloud 雲碟的 Obsidian 資料夾。Obsidian 提醒，在 Windows 使用 iCloud 可能產生重複檔案或造成損毀。

- **跨平台** — 付費的 [Obsidian Sync](https://obsidian.md/sync) 提供版本記錄與端對端加密，適合希望在程式內還原舊版筆記的人。

- **自行管理儲存空間** — [Remotely Save 搭配 WebDAV](../obsidian-remotely-save/) 需要社群外掛，伺服器、權限與備份由自己維護。可參考 [Windows 與 iPhone 同步教學](../obsidian-windows-iphone/)。

## WebDAV 何時不用額外付費？

現有的 WebDAV 帳戶可能就夠用。以 R2 標準儲存為例，若其他儲存桶尚未使用額度，5 GB 的筆記、每月 3 萬次 A 類及 15 萬次 B 類請求均在免費範圍內。在 [R2 試算工具](../r2-storage-costs/)選擇 Obsidian 同步，再加上其他儲存桶的用量。網域和主機費用另計。

## 切換前先測試還原

在測試庫放一篇筆記與一張圖片。同步後另存備份，再修改筆記。將舊版還原到另一個資料夾，確認圖片可開啟後才搬移主庫。同一資料夾只用一種同步方式，並保留[獨立備份](https://obsidian.md/help/backup)。
