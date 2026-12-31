# 在 Cloudflare Workers 和 R2 上部署雲端硬碟

連接私人 R2 儲存桶，設定登入資料，再上傳一個測試檔案。

## 準備儲存桶

啟用 R2，建立專用的空白儲存桶，保持私人存取。儲存空間和請求可能產生費用。

[Cloudflare](https://dash.cloudflare.com/)

[R2 費用試算](../r2-storage-costs/)

## 部署 Worker

1. 連接 GitHub，選取儲存桶並將繫結名稱設為 `BUCKET`
2. 將下列兩個值設為密碼變數，請使用獨立的強密碼。 `WEBDAV_USERNAME`, `WEBDAV_PASSWORD`
3. 確認建置與部署指令 `npm run build`, `npm run deploy`

[Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

## 驗證上傳

在 Worker 網址登入，上傳無敏感資訊的檔案。重新整理後下載，核對檔案內容。若登入失敗，請確認密碼變數並重新部署。

登入後開啟 `/#/setup` 檢查讀寫與 WebDAV。以密碼和期限分享一個測試資料夾，在無痕視窗核對收件者能看到的內容，完成後撤銷連結。

## 檢查部署設定

儲存測試失敗時，請確認繫結名稱及實際儲存貯體。若精靈跳過密鑰，在 Worker 的設定中加入兩個值再重新部署。現有 Pages 站點請先備份再[移轉](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.zh-CN.md)。

## 匯入資料前

上傳小型文字檔，更名後下載並比對內容。另開無痕視窗測試已撤銷的分享。若仍可開啟，請核對連結。大量匯入前查看 [R2 用量與容量上限](../r2-storage-costs/)。
