# Davflare · 權限與隱私

[瀏覽器擴充功能](../extension/README.zh-TW.md) · [Chrome Web Store](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md) · [English / 简体中文](extension-privacy.md)

擴充功能會讀取分頁網址及標題，在本機比對收藏狀態。匯入或寫回 Chrome 書籤需另行授權，僅在你允許的網站啟用側邊面板、擷取或檢查連結。你可在 Chrome 撤銷權限。擴充功能不向開發者傳送分析或廣告資料，不出售資料，也不將資料用於廣告、信用評估或無關用途。

本機模式將書籤、工作區、規則和快照存在 IndexedDB，切換模式不會自動上傳。連線後可確認匯入，本機副本仍會保留。伺服器模式使用你指定的 HTTPS 主機，本機回環可用 HTTP。憑證在本機加密，不隨 Chrome 同步。伺服器可處理 IP、請求、書籤、備註、封面、工作區及快照。Davflare 模式另會同步來源和瀏覽器快取的圖示，不含網頁路徑及查詢參數。

截圖、網頁內容和檔名可能含私人資料。快照可能載入原站資源，公開連結可能讓他人存取。外部 AI 僅在設定並確認後收到模型、所選標題與標籤，語意搜尋另含查詢。金鑰僅在目前對話框使用，請先查閱供應商政策。

快取、草稿、開啟紀錄與佇列可能留在磁碟，連線恢復後會重試。Chrome 可同步位址、目錄和偏好。移除擴充功能只清除本機資料。請另行刪除伺服器資料、備份、匯出、Chrome 書籤和第三方保留的資料。

[回報問題](https://github.com/fanchenggang/Davflare/issues) · [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
