# Android 閱讀（Legado）WebDAV 備份與還原

保留日常書架，在測試環境確認備份可以還原。

## 保留本機副本

先匯出本機備份。在閱讀的 WebDAV 設定填入完整位址 `https://drive.example.com/webdav/` 和部署帳密。使用獨立測試書架。

## 查找備份

新增一筆容易識別的資料，手動備份。在網頁版比對時間和大小，檔案不存在或空白時請勿還原。

## 測試還原

用備用裝置或空白測試環境選取該備份，還原後查找測試資料。[歷史實機驗證](https://github.com/fanchenggang/Davflare/pull/175)涉及帶 `d:` 前綴的 DAV XML。清單空白時，確認伺服器版本和[連線回應](../webdav-errors/)。
