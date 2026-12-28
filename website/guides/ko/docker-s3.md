# Docker Compose와 S3로 비공개 드라이브 운영

자체 서버에 Davflare를 배포하고 외부에 연결하기 전에 재시작 후에도 파일이 유지되는지 확인하세요.

## 스토리지 준비

Docker Compose를 설치합니다. 비어 있는 전용 비공개 버킷과 제한된 인증 정보를 준비합니다. 조건부 쓰기, 멀티파트 업로드, 범위 읽기, 목록 및 메타데이터 지원을 확인합니다.

## 환경 설정과 시작

본인만 읽을 수 있는 `deployment/.env` 파일을 만들고 예시 값을 교체합니다. AWS 기본 주소라면 `S3_ENDPOINT`를 생략합니다. 공급자에 맞게 경로 방식을 지정하고 Git에 올리지 마세요. 프로젝트 루트에서 실행합니다.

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

## 파일 유지 확인

`http://localhost:8080` 에서 파일을 업로드하고 완료 후 `docker compose restart` 를 실행합니다. 다시 로그인해 내려받고 비교합니다. 실패하면 `S3_BUCKET`과 인증 정보를 확인합니다. 버킷을 바꿔도 파일은 이전되지 않습니다.

## 외부 연결

기본 포트는 로컬 전용입니다. 역방향 프록시에서 HTTPS를 설정하고 Host를 유지합니다. `PUBLIC_ORIGIN=https://drive.example.com` 을 추가한 후 시작 명령을 다시 실행합니다.
