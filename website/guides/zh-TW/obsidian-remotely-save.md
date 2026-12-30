# 用 Remotely Save 和 WebDAV 同步電腦與手機的 Obsidian

先備份筆記，再用一篇筆記和一張圖片測試電腦與手機雙向同步。

## 取得位址

同步會將筆記存到自己的雲端硬碟。若要讓讀者瀏覽指定的筆記，請看[文件網站發佈教學](../publish-obsidian/)。

從資料完整的裝置開始。開啟 WebDAV，從更多操作的 WebDAV 面板複製位址與帳號，密碼為 `WEBDAV_PASSWORD`。

![Davflare 的 Obsidian 同步面板顯示 WebDAV 位址與帳號](../../../obsidian-sync-zh-TW.png)

## 設定外掛

在社群外掛中安裝並啟用 Remotely Save。選 Webdav、Basic、深度 `1`，將 `https://drive.example.com/webdav/` 換成實際位址。遠端基礎目錄預設為筆記庫名稱，兩端須相同。輸入憑證並測試連線。

[Remotely Save](https://github.com/remotely-save/remotely-save)

伺服器位址以 `/webdav/` 結尾。兩端的遠端基礎目錄都填入 `FieldNotes` 並按下確認。

## 檢查另一台裝置

建立 `sync-test.md` 加入圖片，手動同步完成後，再於另一端建同名空筆記庫並同步。檢查圖片，新增一行並回傳，確認第一台可讀。

首次同步後，在雲端硬碟找出 `FieldNotes/sync-test.md`。若在位址也加上資料夾名稱，可能會多出一層同名目錄。

## 連線成功但資料空白

核對兩端實際目錄和覆寫設定。`413` 代表檔案過大，WebDAV 單檔須小於 100 MB。大型附件另行備份，刪除也會同步。

[排除 WebDAV 錯誤](../webdav-errors/)

## 筆記有同步，圖片卻不見了

在原始碼模式查看附件路徑，在雲端硬碟逐層確認檔名大小寫。若缺少圖片，檢查傳送端的大小與排除設定。若已有圖片，確認接收端的儲存庫和附件路徑，再同步一次。

## 兩台裝置都有筆記怎麼辦？

暫停自動同步，分別備份兩個筆記庫。用空白筆記庫和未使用的遠端目錄測試。遇到同名檔案時，逐一比對差異、合併要保留的修改，在兩端確認後再開啟自動同步。
