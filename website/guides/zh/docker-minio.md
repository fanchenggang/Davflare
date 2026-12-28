# Docker Compose 自建网盘接入已有 MinIO 桶

让 Davflare 连接 MinIO 的 S3 API，验证容器重启后文件仍能下载。

## 准备私有桶

按 [Docker Compose 部署教程](../docker-s3/)准备独立私有空桶和限权凭据。使用容器能访问的 [S3 API 端点](https://docs.min.io/aistor/administration/console/)，不要填管理控制台地址。

## 填写存储端点

在 `deployment/.env` 中保留登录凭据、存储密钥和区域，按实际 API 地址和桶名替换以下示例。容器内的 localhost 指向 Davflare 容器本身。

```ini
S3_ENDPOINT=https://s3.example.com
S3_BUCKET=davflare-test
S3_PATH_STYLE=true
```

## 验证持久化

在仓库根目录执行下方命令。登录 `http://localhost:8080`，上传一个小文件并在桶中核对。执行 `docker compose restart davflare` 后再下载比对。若存储请求返回 HTML，核对 API 主机和反向代理路径。

```sh
docker compose up -d --build
docker compose ps
```
