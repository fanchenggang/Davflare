# 設定 rclone 連線 WebDAV 並驗證檔案傳輸

在 Davflare 啟用 WebDAV，透過 rclone 驗證來回傳輸。

## 核對端點

需要硬碟時先[部署 Workers](../deploy-cloudflare-workers/)。從 WebDAV 面板複製 `https://drive.example.com/webdav/`，保留末尾斜線，使用部署帳密。

## 新增遠端

執行 `rclone config`，命名 `davflare`，類型選 `webdav`，供應商選 `other`。依提示輸入網址與帳密，保護本機設定檔。

## 雙向測試

在空白資料夾操作。先檢查遠端沒有同名檔案，再執行其餘命令，並於網頁版確認內容。

```sh
rclone lsf davflare:
printf 'Davflare WebDAV test' > davflare-check.txt
rclone copyto davflare-check.txt davflare:davflare-check.txt
rclone cat davflare:davflare-check.txt
```

## 排除錯誤

`401` 核對帳密，`404` 核對功能和路徑，`413` 請以網頁版分段上傳 100 MB 以上檔案。`507` 請檢查上限與待處理上傳。

## 核對讀回的內容

以上指令適用於 POSIX Shell。`rclone cat` 應輸出 `Davflare WebDAV test`。若檔名相符但內容不同，先停止寫入並確認遠端路徑。[用戶端實測表](https://github.com/fanchenggang/Davflare/blob/main/docs/webdav-clients.zh-CN.md)記錄了 rclone 1.75.2 在本機測試中文檔名與 1 MiB 二進位檔的結果。掛載磁碟需另行驗證。
