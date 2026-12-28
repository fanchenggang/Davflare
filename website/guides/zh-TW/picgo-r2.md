# 以 PicGo 上傳 Markdown 圖片到 R2

將截圖送到 Davflare 並把公開連結插入筆記或文章。

## 繫結圖片網域

在同一 Worker 新增 `images.example.com`，設定 `SITES_HOST` 為該主機名，不含協定或路徑，重新部署。保留獨立的 `drive.example.com` 供登入。

## 瀏覽器測試

開啟圖片代管，貼上已遮蔽敏感資訊的截圖。複製 Markdown，用無痕視窗打開網址。任何持有連結的人都可查看。

## 設定 PicGo

建立專用 API 金鑰。下載解壓縮原始碼，從本機匯入 `picgo-plugin-davflare` 目錄。Site URL 填 `https://drive.example.com`，輸入金鑰並選 Davflare 為上傳工具。

[picgo-plugin-davflare](https://github.com/fanchenggang/Davflare/tree/main/picgo-plugin-davflare)

## 圖片無法顯示

上傳到硬碟的 `/api/images`，失敗時核對開關和金鑰。公開網址如 `https://images.example.com/i/{id}`，遇到 404 檢查網域與 `SITES_HOST` 是否一致並指向同一 Worker。

## 在 Markdown 預覽圖片

把圖片連結貼到新筆記，用另一台裝置預覽。本機路徑只在原裝置有效。若無痕視窗正常但預覽空白，請檢查編輯器的外部圖片設定。
