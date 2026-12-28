# Docker Compose で既存の MinIO バケットに接続

Davflare を MinIO の S3 API に接続し、再起動後のファイルを確認します。

## 非公開バケットを準備

[Docker Compose の手順](../docker-s3/)で空の専用バケットと権限を絞った鍵を用意します。管理画面ではなく、コンテナから届く [S3 API](https://docs.min.io/aistor/administration/console/) を使います。

## 接続先を設定

`deployment/.env` の認証情報とリージョンは残し、次の URL とバケット名を置き換えます。localhost はコンテナ自身です。

```ini
S3_ENDPOINT=https://s3.example.com
S3_BUCKET=davflare-test
S3_PATH_STYLE=true
```

## 永続化を確認

リポジトリ直下で以下を実行します。`http://localhost:8080` から小さなファイルを送り、バケットを確認します。`docker compose restart davflare` の後にダウンロードして比較します。HTML が返れば API ホストとプロキシ経路を確認します。

```sh
docker compose up -d --build
docker compose ps
```
