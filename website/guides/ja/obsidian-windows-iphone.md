# Windows と iPhone で Obsidian を WebDAV 同期する手順

Windows に完全な保管庫がある場合に、Remotely Save でノートと画像を iPhone に送り、スマホでの編集をパソコンに戻します。

## ローカルに保管庫を用意

両端末を別々にバックアップします。両方に変更があれば[先に統合](../remotely-save-troubleshooting/#step-4)します。Windows は OneDrive の外に置き、iPhone は「iCloud に保存」をオフにして空の保管庫を作ります。同じフォルダーで[同期方法](https://obsidian.md/help/sync-notes)を併用しないでください。

## Windows から先にアップロード

両方に [Remotely Save](../obsidian-remotely-save/#step-2) を入れます。Windows で WebDAV を選び、末尾が `/webdav/` の HTTPS アドレスを指定します。リモートの基点に新しい `TripTest` を設定し、URL には追加しません。

`Check.md` に `PC-1` と書き、`map.png` を添付して手動同期します。暗号化なしならドライブの `TripTest/Check.md` を確認します。暗号化している場合はログを確認し、両端末の暗号化設定をそろえます。

## iPhone から編集を戻す

同じアカウント、URL、基点を指定し、手動同期が終わるまで Obsidian を開いておきます。画像を開き、ノートに `Phone-2` を追記して同期します。Windows で同期して両方の行を確認します。

空のままなら同期を止めて[パスを確認](../remotely-save-troubleshooting/)します。完全な保管庫が iPhone にある場合は送受信の順番を逆にします。
