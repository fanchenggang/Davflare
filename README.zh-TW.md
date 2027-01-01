# Davflare

[English](README.md) · [简体中文](README.zh-CN.md) · **繁體中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

**在自己的雲端管理檔案和書籤。**

使用 Cloudflare Workers 和 R2 部署 Davflare，透過 WebDAV 同步檔案。瀏覽器擴充功能也能在本機儲存及搜尋書籤。

[官方網站](https://davflare.com/zh-tw/) · [線上體驗](https://davflare.com/zh-tw/demo/) · [部署指南](https://davflare.com/zh-tw/deploy/) · [下載](https://github.com/fanchenggang/Davflare/releases/latest)

**操作教學**　[部署 R2](https://davflare.com/zh-tw/guides/deploy-cloudflare-workers/) · [連接 rclone](https://davflare.com/zh-tw/guides/webdav-server/) · [同步 Obsidian](https://davflare.com/zh-tw/guides/obsidian-remotely-save/) · [Chrome 與 Edge 書籤](https://davflare.com/zh-tw/guides/webdav-bookmark-sync/) · [WebDAV 疑難排解](https://davflare.com/zh-tw/guides/webdav-errors/)

**儲存費用**　[R2 費用試算](https://davflare.com/zh-tw/guides/r2-storage-costs/) · [比較 R2 與 Amazon S3](https://davflare.com/zh-tw/guides/r2-vs-s3/)

**AI 雲端硬碟**　[依資料夾授權](https://davflare.com/zh-tw/ai-drive/) · [用 MCP 或 CLI 預覽重新命名](https://davflare.com/zh-tw/guides/ai-file-organization/)

## 快速開始

請準備 Git 和 Node.js 24，並在專案根目錄執行命令。檔案保存在你選擇的私人儲存空間。儲存和請求可能產生費用。

### Cloudflare Workers + R2

準備啟用 R2 的帳號，將私有儲存貯體繫結為 `BUCKET` 並設定 `WEBDAV_USERNAME` 與 `WEBDAV_PASSWORD` 密鑰。部署後登入 `/#/setup` 並測試上傳和下載。

預設部署 Workers + R2。現有 Pages 與純 R2 部署無須變更。只想加快搜尋，可單獨啟用 D1。若其他工具也會直接寫入同一個儲存桶，可讓 Worker 透過 Cloudflare Queues 接收 R2 通知。 [設定選用的索引同步](docs/worker-index-sync.md)

[部署指南](https://davflare.com/zh-tw/guides/deploy-cloudflare-workers/) · [Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

### Cloudflare Pages

先用以下命令檢查本機建置。依部署精靈更換專案與儲存貯體名稱，只有確認後才使用 `--apply`。

```sh
npm ci
npm run deploy:guided -- --check-build --project=my-davflare --bucket=my-davflare
```

[部署指南](docs/self-host.md#cloudflare-pages)

### Docker + S3

使用專用私有儲存貯體，依指南建立 `deployment/.env`。在 `http://localhost:8080` 測試後再透過 HTTPS 開放。

[部署指南](https://davflare.com/zh-tw/guides/docker-s3/)

## 瀏覽器擴充功能

下載標準版 `davflare-extension.zip` 或取代新分頁的 `davflare-bookmark-newtab.zip` 並解壓縮。開啟 `chrome://extensions/`，啟用開發人員模式並載入含 `manifest.json` 的未封裝資料夾。

在設定選擇本機體驗。用 `Alt+Shift+S` 儲存公開網頁，用 `Alt+Shift+F` 搜尋。資料只保存在此瀏覽器設定檔，移除擴充功能或清除資料前請匯出 JSON。

[瀏覽器擴充功能](extension/README.zh-TW.md) · [隱私政策](docs/extension-privacy.zh-TW.md)

### 獨立 WebDAV

填寫完整的 HTTPS 根位址，不會自動附加 `/webdav/`。需要 Basic、MKCOL、ETag 與條件寫入。請在各裝置使用相同的帳號和資料夾。

[同步指南](https://davflare.com/zh-tw/guides/webdav-bookmark-sync/) · [rclone](https://davflare.com/zh-tw/guides/webdav-server/)

## 說明與贊助

連線失敗時請檢查位址、授權與帳密。回報問題時請遮蔽私人網址、檔名和金鑰。所有功能皆免費，贊助自願。

[回報問題](https://github.com/fanchenggang/Davflare/issues) · [贊助](https://davflare.com/sponsor/?lang=zh-TW) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)
