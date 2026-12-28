# Connect a Docker Compose drive to an existing MinIO bucket

Point Davflare at the MinIO S3 API and verify storage survives a container restart.

## Prepare a private bucket

Follow the [Docker Compose setup](../docker-s3/) with a new private bucket and limited credentials. Use the [S3 API endpoint](https://docs.min.io/aistor/administration/console/) reachable from the container. The console URL serves a different purpose.

## Set the endpoint

Keep the credentials and region in `deployment/.env`. Replace the following values with your API URL and bucket. Inside the Davflare container, localhost points to that container.

```ini
S3_ENDPOINT=https://s3.example.com
S3_BUCKET=davflare-test
S3_PATH_STYLE=true
```

## Check persistence

Run the commands below from the repository root. Sign in at `http://localhost:8080`, upload a small test file and check the bucket. After `docker compose restart davflare`, download it and compare. If you receive HTML, verify the API host and proxy route.

```sh
docker compose up -d --build
docker compose ps
```
