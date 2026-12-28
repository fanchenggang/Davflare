# Docker Compose로 기존 MinIO 버킷 연결

Davflare를 MinIO S3 API에 연결하고 재시작 후 파일을 확인합니다.

## 비공개 버킷 준비

[Docker Compose 안내](../docker-s3/)에 따라 빈 전용 버킷과 제한된 키를 준비합니다. 관리 콘솔 대신 컨테이너에서 접근할 수 있는 [S3 API 주소](https://docs.min.io/aistor/administration/console/)를 사용하세요.

## 주소 설정

`deployment/.env`에 계정, 키와 리전을 유지하고 아래 주소와 버킷 이름을 바꾸세요. localhost는 컨테이너 자신을 가리킵니다.

```ini
S3_ENDPOINT=https://s3.example.com
S3_BUCKET=davflare-test
S3_PATH_STYLE=true
```

## 저장 확인

저장소 루트에서 아래 명령을 실행합니다. `http://localhost:8080`에서 작은 파일을 올리고 버킷을 확인하세요. `docker compose restart davflare` 후 다시 내려받아 비교합니다. HTML이 오면 API 호스트와 프록시 경로를 확인하세요.

```sh
docker compose up -d --build
docker compose ps
```
