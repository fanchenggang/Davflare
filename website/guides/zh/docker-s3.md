# 用 Docker Compose 和 S3 部署私人网盘

在自己的服务器上运行 Davflare，将文件存入专用的 S3 兼容桶。先在本机验证持久化，再配置外部访问。

## 准备存储

准备 Docker Compose 和独立的私有空桶，确认服务支持条件写入、分片上传、范围读取、列表和对象元数据。创建仅限该桶使用的凭据。只需浏览已有桶时，可使用[只读适配器](https://github.com/fanchenggang/Davflare/tree/main/adapters)。

## 填写环境变量

下载 [Davflare 源码](https://github.com/fanchenggang/Davflare)，在仓库根目录创建 `deployment/.env`，限制为仅当前用户可读写。将以下占位值全部替换为自己的配置。使用 AWS 默认地址时省略 `S3_ENDPOINT`，按服务商要求设置路径模式。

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

## 启动并检查持久化

```sh
docker compose up -d --build
docker compose ps
```

打开 `http://localhost:8080` 登录，上传测试文件。确认上传完成后运行 `docker compose restart`，再次登录并下载该文件。启动失败先检查 `S3_BUCKET` 和凭据，切换桶不会迁移旧文件。

## 配置外部访问

默认端口仅监听本机。在反向代理上启用 HTTPS，保留原始 Host，并在环境文件设置 `PUBLIC_ORIGIN=https://drive.example.com`，重新执行启动命令。不要将环境文件提交到 Git。
