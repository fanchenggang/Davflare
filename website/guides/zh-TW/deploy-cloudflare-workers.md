# 用 Cloudflare R2 和 Workers 架設個人雲端硬碟

檔案存入私人 R2 儲存桶，由 Davflare 管理登入和分享。用測試檔案練習上傳、限時分享、撤銷存取及從垃圾桶還原。

## 準備儲存桶

啟用 R2，建立專用的空白儲存桶，保持私人存取。儲存空間和請求可能產生費用。

[Cloudflare](https://dash.cloudflare.com/)

[R2 費用試算](../r2-storage-costs/) · [R2 與 S3 費用比較](../r2-vs-s3/)

## 部署 Worker

1. 連接 GitHub，選取儲存桶並將繫結名稱設為 `BUCKET`
2. 將下列兩個值設為密碼變數，請使用獨立的強密碼。 `WEBDAV_USERNAME`, `WEBDAV_PASSWORD`
3. 確認建置與部署指令 `npm run build`, `npm run deploy`

[Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

## 檢查連線

從分配的 `workers.dev` 網址登入並開啟 `/#/setup`，確認 R2 讀寫檢查通過。若要掛載雲端硬碟，請啟用 WebDAV 並在此確認檢查結果。

## 用兩個資料夾試用個人雲端硬碟

日後從 Worker 的 HTTPS 網址登入。R2 儲存桶存放檔案，Davflare 管理登入、資料夾與分享。請勿啟用儲存桶的公開網址，也不要將管理員密碼交給收件者。

1. 建立 `Private` 和 `Exchange` 兩個資料夾。在電腦上建立 `test.txt`，寫入 `Hello R2`。上傳至 `Exchange`，重新命名為 `check.txt`，重新整理後搜尋並下載，核對內容。
2. 在 `Private` 另放一份測試檔案。只分享 `Exchange`，設定存取碼和 1 天期限。在無痕視窗先輸入錯誤的存取碼，再輸入正確的存取碼。確認看得到 `check.txt`，看不到 `Private` 裡的檔案。
3. 撤銷分享，在新的無痕視窗開啟原連結，確認無法再存取。撤銷連結無法收回對方已下載的副本。

## 從垃圾桶還原，再連接電腦

把 `check.txt` 移到垃圾桶，在垃圾桶中選擇還原。回到 `Exchange` 下載並確認內容仍為 `Hello R2`。垃圾桶也會占用空間，大量移轉前請另存備份。

要在檔案總管或 Finder 使用雲端硬碟，請啟用 WebDAV，複製以 `/webdav/` 結尾的網址。[先以唯讀模式掛載](../webdav-mount/)，確認可看到相同資料夾。若出現 401 或 404，請[檢查帳號與路徑](../webdav-errors/)。

在「設定 → 儲存容量」設定上限，為上傳中的檔案保留空間。容量上限無法限制請求與 Workers 費用，匯入前先[試算 R2 月用量](../r2-storage-costs/)。

## 檢查部署設定

儲存測試失敗時，請確認繫結名稱及實際儲存貯體。若精靈跳過密鑰，在 Worker 的設定中加入兩個值再重新部署。現有 Pages 站點請先備份再[移轉](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.zh-CN.md)。
