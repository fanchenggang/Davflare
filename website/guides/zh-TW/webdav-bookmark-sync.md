# 透過 WebDAV 同步瀏覽器書籤

讓兩台電腦使用同一份 Davflare 書籤庫，也能使用現有 WebDAV 服務。

## 安裝擴充功能

解壓縮標準版或新分頁版。在 `chrome://extensions/` 開啟開發人員模式，載入含 `manifest.json` 的未封裝資料夾。

[davflare-extension.zip · davflare-bookmark-newtab.zip](https://github.com/fanchenggang/Davflare/releases/latest)

## 選擇連線

Davflare 填 `https://drive.example.com` 和帳密。獨立 WebDAV 填完整 HTTPS 根位址，不自動附加 `/webdav/`，需支援 Basic、MKCOL、ETag 與條件寫入。授權指定主機，兩端用相同帳號與 `bookmarks` 資料夾。

## 測試同步

用 `Alt+Shift+S` 儲存公開網頁並加標籤。另一端用 `Alt+Shift+F` 尋找，修改備註後回到第一台重新整理。

## 離線編輯

擴充功能使用獨立書籤庫，按需備份並匯入 Chrome 書籤。重新連線後確認待上傳項目。遇到衝突先載入遠端版本，與草稿比對後再儲存。
