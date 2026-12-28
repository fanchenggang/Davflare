# Windows と macOS で WebDAV を rclone でマウント

エクスプローラーや Finder でファイルを開きます。最初は読み取り専用で試します。

## 接続を確認

[rclone の設定](../webdav-server/)後、`rclone lsf davflare:` を実行します。失敗時はドライバー導入前に[接続を診断](../webdav-errors/)します。

## Windows と WinFsp

[公式手順](https://rclone.org/commands/rclone_mount/)に沿って WinFsp を導入し、未使用のドライブ文字を選びます。エクスプローラーと同じユーザーで実行します。

```powershell
rclone mount davflare: X: --read-only
```

## macOS と macFUSE

マウントに対応した rclone と macFUSE を使います。空のフォルダーを新規作成します。既存の場合は両方の名前を変更します。

```sh
mkdir "$HOME/Davflare-test" &&
  rclone mount davflare: "$HOME/Davflare-test" --read-only
```

## 確認と解除

端末を開いたまま小さなファイルをウェブ版と比較します。ファイルを閉じて端末で Ctrl+C を押します。解除後もウェブ版のファイルは残ります。
