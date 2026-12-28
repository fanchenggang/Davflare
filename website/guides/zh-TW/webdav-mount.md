# 在 Windows 和 macOS 用 rclone 掛載 WebDAV

讓檔案總管或 Finder 顯示雲端檔案。先以唯讀方式掛載，避免變更遠端資料。

## 測試遠端

先[設定 rclone](../webdav-server/)，執行 `rclone lsf davflare:`。若失敗，先[排查連線](../webdav-errors/)，再安裝驅動程式。

## Windows 與 WinFsp

依 [rclone 掛載說明](https://rclone.org/commands/rclone_mount/)安裝 WinFsp，選用空閒磁碟機代號，在檔案總管的同一使用者工作階段執行。

```powershell
rclone mount davflare: X: --read-only
```

## macOS 與 macFUSE

使用支援掛載的 rclone 與 macFUSE。請建立空目錄。若目錄已存在，請一併換掉兩處名稱。

```sh
mkdir "$HOME/Davflare-test" &&
  rclone mount davflare: "$HOME/Davflare-test" --read-only
```

## 確認並卸載

保持終端機開啟，在檔案總管或 Finder 比對小檔案。關閉檔案後按 Ctrl+C。掛載消失後，網頁版應仍能讀取原檔。
