# Cloudflare R2와 Workers로 개인 클라우드 드라이브 만들기

파일은 비공개 R2 버킷에 저장하고 로그인과 공유는 Davflare에서 관리합니다. 테스트 파일로 업로드, 기간 제한 공유, 링크 해제와 휴지통 복원을 확인합니다.

## 버킷 준비

R2를 활성화하고 전용 빈 버킷을 만드세요. 공개 액세스는 비활성화 상태로 유지하세요. 저장 공간과 요청에 요금이 부과될 수 있습니다.

[Cloudflare](https://dash.cloudflare.com/)

[R2 요금 계산기](../r2-storage-costs/) · [R2와 S3 요금 비교](../r2-vs-s3/)

## Worker 배포

1. GitHub를 연결하고 버킷을 선택하세요. 바인딩 이름은 다음과 같이 설정합니다. `BUCKET`
2. 다음 두 값을 보안 비밀로 설정하고 다른 곳에서 사용하지 않는 비밀번호를 지정하세요. `WEBDAV_USERNAME`, `WEBDAV_PASSWORD`
3. 빌드 및 배포 명령을 확인하세요. `npm run build`, `npm run deploy`

[Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

## 연결 확인

발급된 `workers.dev` 주소로 로그인하고 `/#/setup`에서 R2 읽기와 쓰기를 확인하세요. 드라이브를 마운트하려면 WebDAV를 켜고 여기서 검사 결과를 확인하세요.

## 두 폴더로 공유 범위 확인하기

이후에는 Worker의 HTTPS 주소로 로그인하세요. 파일은 R2에 저장하고 폴더와 공유는 Davflare에서 관리합니다. 버킷의 공개 URL은 꺼 두세요. 관리자 비밀번호를 공유 상대에게 보내지 마세요.

1. `Private`과 `Exchange` 폴더를 만드세요. 컴퓨터에서 `test.txt`에 `Hello R2`를 적고 `Exchange`에 올리세요. 이름을 `check.txt`로 바꾼 다음 새로고침하고 검색해서 내려받으세요.
2. `Private`에는 다른 테스트 파일을 넣으세요. `Exchange`만 공유하고 액세스 코드와 1일 만료를 설정하세요. 시크릿 창에서 틀린 코드와 올바른 코드를 차례로 입력하세요. `check.txt`는 보이고 `Private`의 파일은 보이지 않아야 합니다.
3. 공유를 해제한 뒤 새 시크릿 창에서 기존 링크로 접근할 수 없는지 확인하세요. 이미 다운로드한 사본은 상대방에게 남습니다.

## 휴지통에서 복원하고 컴퓨터 연결하기

`check.txt`를 휴지통으로 이동한 뒤 휴지통에서 복원하세요. `Exchange`에서 다시 내려받고 내용이 `Hello R2`인지 확인하세요. 휴지통도 용량을 사용합니다. 대량 이전 전에는 별도 백업을 만드세요.

WebDAV를 켜고 `/webdav/`로 끝나는 주소를 복사하세요. [먼저 읽기 전용으로 마운트](../webdav-mount/)해서 같은 폴더가 보이는지 확인하세요. 401 또는 404가 발생하면 [인증 정보와 경로를 확인](../webdav-errors/)하세요.

설정에서 업로드 중인 파일을 위한 여유 공간을 남기고 용량 한도를 정하세요. 요청 및 Workers 요금에는 이 한도가 적용되지 않습니다. 이전 전에 [R2 월 요금을 계산](../r2-storage-costs/)하세요.

## 배포 설정 확인

저장에 실패하면 바인딩 이름과 실제 버킷을 확인하세요. 마법사에서 보안 비밀을 건너뛰었다면 Worker 설정에서 두 값을 추가하고 다시 배포하세요. 기존 Pages 프로젝트는 [이전](https://github.com/fanchenggang/Davflare/blob/main/docs/deploy.md) 전에 백업하세요.
