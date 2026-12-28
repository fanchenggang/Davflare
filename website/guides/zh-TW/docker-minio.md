# 用 Docker Compose 將自架雲端硬碟接到 MinIO

將 Davflare 連到現有 MinIO 的 S3 API，確認容器重新啟動後仍可下載。

## 準備私有儲存桶

依 [Docker Compose 教學](../docker-s3/)準備空白私有桶和限權金鑰。使用容器可連線的 [S3 API 端點](https://docs.min.io/aistor/administration/console/)，請勿填入管理主控台網址。

## 設定端點

在 `deployment/.env` 保留登入資訊、金鑰與區域。將以下網址與桶名換成實際值。容器內的 localhost 指向 Davflare 容器本身。

```ini
S3_ENDPOINT=https://s3.example.com
S3_BUCKET=davflare-test
S3_PATH_STYLE=true
```

## 確認資料持久性

在專案根目錄執行下方指令。登入 `http://localhost:8080`，上傳小檔並檢查桶內物件。執行 `docker compose restart davflare` 後下載比對。若回傳 HTML，檢查 API 主機與代理路徑。

```sh
docker compose up -d --build
docker compose ps
```
