# Davflare · 瀏覽器擴充功能

[English](README.md) · [简体中文](README.zh-CN.md) · **繁體中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

← [Davflare](../README.zh-TW.md) · [官方網站](https://davflare.com/zh-tw/) · [線上體驗](https://davflare.com/zh-tw/demo/) · [部署指南](https://davflare.com/zh-tw/deploy/) · [下載](https://github.com/fanchenggang/Davflare/releases/latest)

## 安裝與本機體驗

下載標準版 `davflare-extension.zip` 或取代新分頁的 `davflare-bookmark-newtab.zip` 並解壓縮。開啟 `chrome://extensions/`，啟用開發人員模式並載入含 `manifest.json` 的未封裝資料夾。

在設定選擇本機體驗。用 `Alt+Shift+S` 儲存公開網頁，用 `Alt+Shift+F` 搜尋。資料只保存在此瀏覽器設定檔，移除擴充功能或清除資料前請匯出 JSON。

## Davflare

準備啟用 R2 的帳號，將私有儲存貯體繫結為 `BUCKET` 並設定 `WEBDAV_USERNAME` 與 `WEBDAV_PASSWORD` 密鑰。部署後登入 `/#/setup` 並測試上傳和下載。

[部署指南](https://davflare.com/zh-tw/guides/deploy-cloudflare-workers/)

## 獨立 WebDAV

填寫完整的 HTTPS 根位址，不會自動附加 `/webdav/`。需要 Basic、MKCOL、ETag 與條件寫入。請在各裝置使用相同的帳號和資料夾。

[同步指南](https://davflare.com/zh-tw/guides/webdav-bookmark-sync/)

## 權限與隱私

擴充功能會讀取分頁網址及標題，在本機比對收藏狀態。匯入或寫回 Chrome 書籤需另行授權，僅在你允許的網站啟用側邊面板、擷取或檢查連結。你可在 Chrome 撤銷權限。擴充功能不向開發者傳送分析或廣告資料，不出售資料，也不將資料用於廣告、信用評估或無關用途。

[隱私政策](../docs/extension-privacy.zh-TW.md) · [Chrome Web Store](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md)

## 說明與贊助

連線失敗時請檢查位址、授權與帳密。回報問題時請遮蔽私人網址、檔名和金鑰。所有功能皆免費，贊助自願。

[回報問題](https://github.com/fanchenggang/Davflare/issues) · [贊助](https://davflare.com/sponsor/?lang=zh-TW) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)
