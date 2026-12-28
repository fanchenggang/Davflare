# Docker Compose と S3 で非公開ドライブを構築

自分のサーバーで運用し、外部から接続する前に永続性を確認します。

## ストレージの準備

Docker Compose を導入し、空の専用バケットと権限を限定した認証情報を用意します。条件付き書き込み、分割アップロード、範囲読み取り、一覧とメタデータの対応を確認します。

## 環境設定と起動

本人のみ読める `deployment/.env` を作成し、例の値を差し替えます。AWS の標準接続では `S3_ENDPOINT` を省略します。パス形式は提供元に合わせ、設定ファイルは Git に含めません。プロジェクト直下で起動します。

```ini
WEBDAV_USERNAME=replace-user
WEBDAV_PASSWORD=replace-with-a-unique-password
S3_BUCKET=replace-bucket
S3_ENDPOINT=https://s3.example.com
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=replace-id
AWS_SECRET_ACCESS_KEY=replace-secret
S3_PATH_STYLE=true
```

```sh
docker compose up -d --build
docker compose ps
```

## 永続性の確認

`http://localhost:8080` でテストファイルをアップロードし、完了後に `docker compose restart` を実行します。再ログインしてダウンロードし、比較します。失敗時は `S3_BUCKET` と認証情報を確認します。バケット変更による自動移行はありません。

## 外部アクセス

初期状態ではローカル接続のみです。リバースプロキシで HTTPS を有効にして Host を保持し、`PUBLIC_ORIGIN=https://drive.example.com` を設定して起動コマンドを再実行します。
