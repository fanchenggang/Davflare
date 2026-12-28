# 用 Docker Compose 與 S3 架設私有雲端硬碟

在自己的伺服器部署 Davflare，確認重啟後資料仍在，再開放遠端存取。

## 準備儲存空間

安裝 Docker Compose，建立專用的空白私有儲存貯體與受限憑證。確認支援條件寫入、分段上傳、範圍讀取、清單和中繼資料。

## 設定與啟動

建立僅本人可讀的 `deployment/.env`，替換下列範例值，勿提交到 Git。AWS 預設端點可省略 `S3_ENDPOINT`，依供應商設定路徑樣式。在專案根目錄執行啟動命令。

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

## 確認資料保留

登入 `http://localhost:8080` 上傳測試檔案。完成後執行 `docker compose restart`，再次登入並下載比對。啟動失敗時檢查憑證與 `S3_BUCKET`。更換儲存貯體不會移轉資料。

## 遠端存取

預設僅接受本機連線。反向 Proxy 請啟用 HTTPS、保留 Host 標頭，並在環境檔加入 `PUBLIC_ORIGIN=https://drive.example.com` 後重新執行啟動命令。
