# rclone WebDAV 연결과 파일 전송 확인

Davflare에서 WebDAV를 켜고 rclone으로 송수신을 확인합니다.

## 엔드포인트 확인

필요하면 [Workers를 배포](../deploy-cloudflare-workers/)하세요. WebDAV 패널에서 `https://drive.example.com/webdav/` 처럼 마지막 슬래시까지 복사하고 배포 시 설정한 인증 정보를 사용합니다.

## 원격 추가

`rclone config` 에서 이름 `davflare`, 형식 `webdav`, 공급자 `other` 를 선택합니다. 주소와 인증 정보를 입력하고 설정 파일을 보호합니다.

## 전송 테스트

빈 폴더에서 먼저 원격 목록을 확인합니다. 같은 이름의 파일이 없을 때만 업로드합니다. 웹에서도 내용을 확인하세요.

```sh
rclone lsf davflare:
printf 'Davflare WebDAV test' > davflare-check.txt
rclone copyto davflare-check.txt davflare:davflare-check.txt
rclone cat davflare:davflare-check.txt
```

## 오류 해결

`401` 은 인증 정보, `404` 는 경로와 설정을 확인합니다. `413` 이면 100 MB 이상 파일을 웹에서 분할 업로드합니다. `507` 은 용량과 대기 중인 전송을 확인합니다.

## 읽어 온 내용 비교

위 명령은 POSIX 셸용입니다. `rclone cat`의 출력은 `Davflare WebDAV test`입니다. 이름만 같고 내용이 다르면 쓰기를 멈추고 경로를 확인하세요. [호환성 기록](https://github.com/fanchenggang/Davflare/blob/main/docs/webdav-clients.md)에서는 로컬 서버와 rclone 1.75.2로 중국어 파일명과 1 MiB 바이너리를 확인했습니다. 마운트는 따로 확인해야 합니다.
