# Cloudflare Workers와 R2에 드라이브 배포하기

비공개 R2 버킷을 연결하고 로그인 정보를 설정한 후 테스트 파일을 업로드합니다.

## 버킷 준비

R2를 활성화하고 전용 빈 버킷을 만드세요. 공개 액세스는 비활성화 상태로 유지하세요. 저장 공간과 요청에 요금이 부과될 수 있습니다.

[Cloudflare](https://dash.cloudflare.com/)

[R2 요금 계산기](../r2-storage-costs/)

## Worker 배포

1. GitHub를 연결하고 버킷을 선택하세요. 바인딩 이름은 다음과 같이 설정합니다. `BUCKET`
2. 다음 두 값을 보안 비밀로 설정하고 다른 곳에서 사용하지 않는 비밀번호를 지정하세요. `WEBDAV_USERNAME`, `WEBDAV_PASSWORD`
3. 빌드 및 배포 명령을 확인하세요. `npm run build`, `npm run deploy`

[Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

## 업로드 확인

Worker 주소에서 로그인한 후 민감한 정보가 없는 파일을 업로드하세요. 새로고침한 후 파일을 내려받아 내용을 확인하세요. 로그인할 수 없다면 보안 비밀을 확인하고 다시 배포하세요.

로그인 후 `/#/setup` 에서 읽기, 쓰기와 WebDAV를 확인합니다. 테스트 폴더에 만료일과 암호를 설정하고 시크릿 창에서 수신자 화면을 확인한 후 링크를 취소합니다.

## 배포 설정 확인

저장에 실패하면 바인딩 이름과 실제 버킷을 확인하세요. 마법사에서 보안 비밀을 건너뛰었다면 Worker 설정에서 두 값을 추가하고 다시 배포하세요. 기존 Pages 프로젝트는 [이전](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.md) 전에 백업하세요.

## 자료를 옮기기 전에

작은 텍스트 파일을 올리고 이름을 바꾼 뒤 다시 내려받아 내용을 비교하세요. 새 시크릿 창에서 취소한 공유가 열리면 링크를 다시 확인하세요. 일괄 전송 전 [R2 사용량과 한도](../r2-storage-costs/)를 확인하세요.
