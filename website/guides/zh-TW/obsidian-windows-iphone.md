# Windows 和 iPhone 透過 WebDAV 同步 Obsidian 的步驟

從 Windows 上的完整筆記庫開始，用 Remotely Save 確認 iPhone 收到筆記和附件，再將手機的修改傳回電腦。

## 準備兩個本機筆記庫

先分別備份。兩端都編輯過時，[先合併內容](../remotely-save-troubleshooting/#step-4)。Windows 選用 OneDrive 以外的本機資料夾。在 iPhone 的 Obsidian 建立空庫，關閉「儲存到 iCloud」。同一資料夾只用[一種同步方式](https://obsidian.md/help/sync-notes)。

## 先從 Windows 上傳

兩端安裝 [Remotely Save](../obsidian-remotely-save/#step-2)。電腦端選 WebDAV，輸入以 `/webdav/` 結尾的 HTTPS 網址。遠端基底資料夾用新目錄，例如 `TripTest`，網址不要再加上目錄名稱。

建立 `Check.md`，寫入 `PC-1`，插入 `map.png` 後手動同步。未啟用外掛加密時，在雲端硬碟檢查 `TripTest/Check.md`。若有加密，查看同步記錄並確認兩端加密設定一致。

## 用手機修改，再回電腦確認

iPhone 填入相同帳戶、網址與基底資料夾。保持 Obsidian 在前景，直到手動同步完成。開啟圖片，在筆記末端加上 `Phone-2`，再次同步。電腦同步後確認兩行文字都在，再繼續編輯。

若手機仍是空庫，先暫停並[檢查遠端路徑](../remotely-save-troubleshooting/)。若完整副本在 iPhone，則改由手機先上傳。
