# Davflare

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · **日本語** · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

**ファイルとブックマークを自分のクラウドで管理。**

Cloudflare Workers と R2 で Davflare を運用し、WebDAV でファイルを同期できます。ブラウザー拡張機能ではローカルでのブックマーク保存と検索も可能です。

[公式サイト](https://davflare.com/ja/) · [デモ](https://davflare.com/ja/demo/) · [デプロイ手順](https://davflare.com/ja/deploy/) · [ダウンロード](https://github.com/fanchenggang/Davflare/releases/latest)

**実践ガイド**　[R2 にデプロイ](https://davflare.com/ja/guides/deploy-cloudflare-workers/) · [rclone の接続](https://davflare.com/ja/guides/webdav-server/) · [Obsidian の同期](https://davflare.com/ja/guides/obsidian-remotely-save/) · [Chrome と Edge のブックマーク](https://davflare.com/ja/guides/webdav-bookmark-sync/) · [WebDAV のエラー](https://davflare.com/ja/guides/webdav-errors/)

**ストレージ料金**　[R2 料金計算機](https://davflare.com/ja/guides/r2-storage-costs/) · [R2 と Amazon S3 の料金を比較](https://davflare.com/ja/guides/r2-vs-s3/)

**AI でファイル整理**　[アクセスをフォルダ単位で許可](https://davflare.com/ja/ai-drive/) · [MCP または CLI で名前の変更をプレビュー](https://davflare.com/ja/guides/ai-file-organization/)

## クイックスタート

Git と Node.js 24 を用意し、プロジェクト直下で実行します。保存先は自分で選ぶ非公開のストレージです。保存やリクエストに料金が発生する場合があります。

### Cloudflare Workers + R2

R2 を有効にし、非公開バケットを `BUCKET` としてバインドします。`WEBDAV_USERNAME` と `WEBDAV_PASSWORD` をシークレットに設定します。公開後は `/#/setup` にログインし、送受信を試します。

既定の構成は Workers + R2 です。既存の Pages や R2 のみの環境はそのまま使えます。検索を高速化するには D1 だけを追加できます。別のツールもバケットに書き込む場合は、Worker で Cloudflare Queues 経由の R2 通知を受信できます。 [任意のインデックス同期を設定する](docs/worker-index-sync.md)

[デプロイ手順](https://davflare.com/ja/guides/deploy-cloudflare-workers/) · [Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

### Cloudflare Pages

以下でローカルビルドを確認します。ウィザードでプロジェクト名とバケット名を変更し、内容を確認してから `--apply` を使います。

```sh
npm ci
npm run deploy:guided -- --check-build --project=my-davflare --bucket=my-davflare
```

[デプロイ手順](docs/self-host.md#cloudflare-pages)

### Docker + S3

専用の非公開バケットを用意し、手順に沿って `deployment/.env` を作ります。`http://localhost:8080` で試してから HTTPS で公開します。

[デプロイ手順](https://davflare.com/ja/guides/docker-s3/)

## ブラウザー拡張機能

通常版 `davflare-extension.zip` または新しいタブを置き換える `davflare-bookmark-newtab.zip` をダウンロードして展開します。`chrome://extensions/` でデベロッパーモードを有効にし、`manifest.json` のあるフォルダーを読み込みます。

設定でローカルモードを選びます。公開ページで `Alt+Shift+S` を押して保存し、`Alt+Shift+F` で検索します。データは現在のプロファイルに保存されます。アンインストールやデータ削除の前に JSON に書き出してください。

[ブラウザー拡張機能](extension/README.ja.md) · [プライバシーポリシー](docs/extension-privacy.ja.md)

### 単独の WebDAV

HTTPS の完全なルートを指定します。`/webdav/` は追加されません。Basic、MKCOL、ETag、条件付き書き込みが必要です。端末間で同じアカウントとフォルダーを使います。

[同期ガイド](https://davflare.com/ja/guides/webdav-bookmark-sync/) · [rclone](https://davflare.com/ja/guides/webdav-server/)

## サポートと支援

接続できない場合は URL、権限、認証情報を確認します。報告には非公開 URL、ファイル名、キーを載せないでください。全機能は無料で、支援は任意です。

[問題を報告](https://github.com/fanchenggang/Davflare/issues) · [支援する](https://davflare.com/sponsor/?lang=ja) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)
