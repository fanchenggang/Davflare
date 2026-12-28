# WebDAV 401、403、404、413 與 507 錯誤排查

用唯讀目錄查詢區分登入問題、路徑錯誤、檔案過大與容量不足。

## 先測試端點

在 curl 指令中換成自己的網域與帳號，依提示輸入密碼。正常目錄通常回傳 `207 Multi-Status` 和 XML。若收到 `200` 與 HTML 登入頁，請核對路由。

```sh
curl -i -u USERNAME -X PROPFIND -H "Depth: 0" https://drive.example.com/webdav/
```

## 401 或 403

`401` 請核對帳密與代理是否轉送 Authorization。`403` 且顯示 `WebDAV protocol is not enabled` 時，確認部署環境同時設有帳號與密碼。HTML 拒絕頁可能來自代理。

## 404 或目錄空白

核對 WebDAV 開關、結尾斜線與大小寫，從根目錄逐層測試。`207` 中的 propstat 出現 `404` 可能只表示缺少某項屬性。

## 上傳時出現 413 或 507

改用小檔案重試。`413` 時，100 MB 以上含 100 MB 的檔案改用網頁分段上傳，小檔則檢查代理上限。`507` 請查[容量與未完成的上傳](../r2-storage-costs/)。
