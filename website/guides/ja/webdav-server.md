# rclone で WebDAV に接続して転送を確認する

Davflare で WebDAV を有効にし、rclone で往復テストを行います。

## 接続先を確認

必要に応じて [Workers をデプロイ](../deploy-cloudflare-workers/)します。WebDAV パネルから `https://drive.example.com/webdav/` のような URL を末尾のスラッシュ付きでコピーし、デプロイ時の認証情報を使います。

## リモート追加

`rclone config` を実行し、名前 `davflare`、種類 `webdav`、提供元 `other` を選びます。URL と認証情報を入力し、設定ファイルを保護します。

## 送受信のテスト

空のディレクトリで操作します。先に一覧を確認し、同名ファイルがない場合だけ送信します。ウェブ版で内容を確認します。

```sh
rclone lsf davflare:
printf 'Davflare WebDAV test' > davflare-check.txt
rclone copyto davflare-check.txt davflare:davflare-check.txt
rclone cat davflare:davflare-check.txt
```

## エラー時

`401` は認証、`404` はパスと機能設定を確認します。`413` で 100 MB 以上の場合はウェブ版から分割送信します。`507` は容量と保留中の転送を確認します。

## 読み取った内容を照合する

上の例は POSIX シェル用です。`rclone cat` で `Davflare WebDAV test` と表示されます。内容が違う場合は書き込みを止め、パスを確認してください。[動作記録](https://github.com/fanchenggang/Davflare/blob/main/docs/webdav-clients.md)では rclone 1.75.2 とローカル環境で中国語のファイル名と 1 MiB のバイナリを確認しました。マウントは別途確認が必要です。
