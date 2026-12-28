# WebDAV로 Chrome과 Edge의 북마크 동기화

Davflare 또는 기존 WebDAV로 두 컴퓨터의 북마크, 태그와 메모를 동기화합니다.

## 확장 프로그램 설치

일반판 또는 새 탭 버전을 압축 해제합니다. `chrome://extensions/` 에서 개발자 모드를 켜고 `manifest.json` 이 있는 폴더를 불러옵니다.

[davflare-extension.zip · davflare-bookmark-newtab.zip](https://github.com/fanchenggang/Davflare/releases/latest)

## 연결 선택

Davflare는 `https://drive.example.com` 과 인증 정보를 사용합니다. 독립 WebDAV는 전체 HTTPS 루트를 입력하세요. `/webdav/` 는 자동 추가되지 않습니다. Basic, MKCOL, ETag, 조건부 쓰기가 필요합니다. 호스트를 허용하고 동일한 계정과 `bookmarks` 폴더를 사용합니다.

## 동기화 테스트

공개 페이지에서 `Alt+Shift+S` 로 저장하고 태그를 추가합니다. 다른 기기에서 `Alt+Shift+F` 로 찾아 메모를 변경한 후 첫 기기에서 새로고침합니다.

## 오프라인 변경

확장 프로그램은 독립 라이브러리를 사용합니다. Chrome 북마크는 백업 후 가져오세요. 연결이 복구되면 대기 항목을 확인합니다. 충돌 시 원격 버전과 초안을 비교한 후 저장합니다.

## Edge에서 같은 라이브러리 열기

`edge://extensions/`에서 개발자 모드를 켜고 압축을 푼 폴더를 로드합니다. Chrome에서 링크를 저장하고 업로드가 끝나면 Edge 확장 프로그램에서 확인합니다. 비어 있으면 가져오기 전에 연결 방식, 사이트 권한과 경로를 확인하세요. 기본 즐겨찾기는 자동으로 바뀌지 않습니다.
