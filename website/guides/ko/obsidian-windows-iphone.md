# Windows와 iPhone에서 WebDAV로 Obsidian 동기화하기

Windows의 전체 보관함에서 시작해 Remotely Save로 iPhone에 노트와 첨부 파일을 보낸 뒤 휴대폰의 편집 내용이 PC에 도착하는지 확인하세요.

## 기기마다 로컬 보관함 준비

두 기기를 별도로 백업하세요. 양쪽에 변경 사항이 있다면 [먼저 병합](../remotely-save-troubleshooting/#step-4)하세요. Windows에서는 OneDrive 밖의 로컬 폴더를 쓰고 iPhone에서는 iCloud 저장을 끄고 빈 보관함을 만드세요. 한 폴더에는 [동기화 서비스](https://obsidian.md/help/sync-notes) 하나만 사용하세요.

## Windows에서 먼저 업로드

양쪽에 [Remotely Save](../obsidian-remotely-save/#step-2)를 설치하세요. PC에서 WebDAV를 선택하고 `/webdav/`로 끝나는 HTTPS 주소를 입력하세요. 원격 기본 폴더를 새 이름인 `TripTest`로 지정하고 URL에는 추가하지 마세요.

`Check.md`에 `PC-1`을 적고 `map.png`를 첨부해 수동으로 동기화하세요. 암호화를 쓰지 않으면 드라이브에서 `TripTest/Check.md`를 확인하세요. 암호화를 쓰면 로그를 확인하고 양쪽 암호화 설정을 맞추세요.

## 휴대폰 수정 내용 확인

iPhone에 같은 계정, URL, 기본 폴더를 입력하세요. 수동 동기화가 끝날 때까지 Obsidian을 열어 두세요. 이미지를 열고 노트에 `Phone-2`를 추가해 동기화하세요. PC에서 동기화한 후 두 줄을 확인하세요.

여전히 비어 있으면 중지하고 [원격 경로를 확인](../remotely-save-troubleshooting/)하세요. iPhone에 전체 보관함이 있다면 업로드와 다운로드 순서를 바꾸세요.
