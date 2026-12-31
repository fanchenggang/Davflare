# Cloudflare Workers と R2 にドライブを構築する

非公開の R2 バケットを接続し、ログインを設定してテストファイルをアップロードします。

## バケットを準備する

R2 を有効にし、専用の空のバケットを作成します。公開アクセスは無効にしてください。ストレージとリクエストには料金が発生する場合があります。

[Cloudflare](https://dash.cloudflare.com/)

[R2 料金計算機](../r2-storage-costs/)

## Worker をデプロイする

1. GitHub を接続し、バケットを選択します。バインディング名は次のとおりです。 `BUCKET`
2. 以下の 2 つをシークレットとして設定します。パスワードは他のサービスと共有しないでください。 `WEBDAV_USERNAME`, `WEBDAV_PASSWORD`
3. ビルドとデプロイのコマンドを確認します。 `npm run build`, `npm run deploy`

[Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

## アップロードを確認する

Worker の URL でログインし、機密情報を含まないファイルをアップロードします。再読み込み後にダウンロードし、内容を確認します。ログインできない場合はシークレットを確認して再デプロイします。

ログイン後に `/#/setup` で読み書きと WebDAV を確認します。テストフォルダーに期限とパスコードを設定して共有し、プライベートウィンドウで表示を確認してからリンクを無効にします。

## 設定の見直し

保存に失敗したら、バインディング名と実際のバケットを確認します。ウィザードでシークレットが未設定なら Worker の設定で両方を追加して再デプロイします。既存の Pages は[移行前](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.md)にバックアップします。

## データ移行の前に

小さなテキストをアップロードし、名前を変えてダウンロードした後、内容を照合します。共有を解除した URL が新しいプライベートウィンドウで開く場合は対象を確認します。一括移行前に [R2 の使用量と上限](../r2-storage-costs/)を確認します。
