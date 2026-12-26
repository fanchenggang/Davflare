# Run a private drive with Docker Compose and S3

Host Davflare on your server with a dedicated S3-compatible bucket. Verify persistence locally before exposing the drive through a proxy.

## Prepare storage

Install Docker Compose. Create a private empty bucket and credentials scoped to that bucket. Verify support for conditional writes, multipart uploads, range reads, listing and object metadata. To browse an existing bucket, consider a [read-only adapter](https://github.com/fanchenggang/Davflare/tree/main/adapters).

## Configure the environment

Download the [Davflare source](https://github.com/fanchenggang/Davflare). Create `deployment/.env` in the repository with access limited to your user. Replace the sample values below. Omit `S3_ENDPOINT` for the default AWS endpoint and choose path-style addressing according to your provider.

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

## Start and verify persistence

```sh
docker compose up -d --build
docker compose ps
```

Sign in at `http://localhost:8080` and upload a test file. Once it finishes, run `docker compose restart`, sign in and download it again. If startup fails, check `S3_BUCKET` and credentials first. Changing buckets does not migrate data.

## Enable remote access

The default port listens on loopback only. Configure HTTPS on your reverse proxy, preserve the original Host header and add `PUBLIC_ORIGIN=https://drive.example.com` to the environment file. Repeat the startup command. Keep credentials out of Git.
