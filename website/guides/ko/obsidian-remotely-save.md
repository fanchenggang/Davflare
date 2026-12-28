# WebDAV와 Remotely Save로 Obsidian 동기화

노트를 백업하고 컴퓨터와 휴대전화 사이에 노트와 이미지를 양방향으로 전송하세요.

## WebDAV 주소 확인

전체 보관함이 있는 기기에서 시작합니다. WebDAV를 켜고 추가 작업 패널에서 주소와 사용자명을 복사합니다. 암호는 `WEBDAV_PASSWORD` 값입니다.

## 플러그인 설정

커뮤니티 플러그인에서 Remotely Save를 설치하고 켭니다. Webdav, Basic, 깊이 `1` 을 선택하고 `https://drive.example.com/webdav/` 를 실제 주소로 바꿉니다. 기본 원격 폴더는 보관함 이름이며 두 기기에서 일치해야 합니다. 인증 정보를 넣고 연결을 확인합니다.

[Remotely Save](https://github.com/remotely-save/remotely-save)

## 다른 기기 확인

`sync-test.md` 에 이미지를 넣고 동기화를 마칩니다. 두 번째 기기에 같은 이름의 빈 보관함을 만들고 동기화합니다. 이미지를 확인하고 한 줄을 추가한 뒤 동기화해 첫 기기에서 확인합니다.

## 노트가 안 보일 때

실제 원격 경로를 비교하세요. `413` 오류가 발생하면 첨부 크기를 확인합니다. WebDAV 파일은 100 MB 미만이어야 합니다. 대용량 파일은 제외해 따로 백업하세요. 삭제도 전파됩니다.
