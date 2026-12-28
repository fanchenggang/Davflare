# Android Legado에서 WebDAV 백업 및 복원

기존 책장을 덮어쓰지 않고 별도 환경에서 복원을 확인합니다.

## 로컬 사본 보관

먼저 로컬 백업을 내보냅니다. Legado WebDAV 설정에 `https://drive.example.com/webdav/`와 배포 계정을 입력하고 테스트 책장을 사용하세요.

## 백업 파일 확인

알아보기 쉬운 항목을 추가하고 수동 백업합니다. 웹에서 시각과 크기를 확인하세요. 파일이 없거나 비어 있으면 복원하지 마세요.

## 복원 시험

여분의 기기나 빈 환경에서 해당 백업을 복원하고 항목을 찾으세요. [기존 기기 테스트](https://github.com/fanchenggang/Davflare/pull/175)에서는 DAV XML에 `d:` 접두사가 필요했습니다. 목록이 비면 서버 버전과 [응답](../webdav-errors/)을 확인하세요.
