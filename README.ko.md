# Davflare

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · **한국어** · [Deutsch](README.de.md) · [Русский](README.ru.md)

**내 클라우드에서 파일과 북마크를 관리하세요.**

Cloudflare Workers와 R2에 Davflare를 배포하고 WebDAV로 파일을 동기화하세요. 브라우저 확장 프로그램에서 북마크를 기기에 저장하고 검색할 수도 있습니다.

[공식 사이트](https://davflare.com/ko/) · [데모](https://davflare.com/ko/demo/) · [배포 가이드](https://davflare.com/ko/deploy/) · [다운로드](https://github.com/fanchenggang/Davflare/releases/latest)

**실전 가이드**　[R2 배포](https://davflare.com/ko/guides/deploy-cloudflare-workers/) · [rclone 연결](https://davflare.com/ko/guides/webdav-server/) · [Obsidian 동기화](https://davflare.com/ko/guides/obsidian-remotely-save/) · [Chrome과 Edge 북마크](https://davflare.com/ko/guides/webdav-bookmark-sync/) · [WebDAV 오류](https://davflare.com/ko/guides/webdav-errors/)

**스토리지 비용**　[R2 요금 계산기](https://davflare.com/ko/guides/r2-storage-costs/) · [R2와 Amazon S3 요금 비교](https://davflare.com/ko/guides/r2-vs-s3/)

**AI 파일 정리**　[폴더별 접근 권한 설정](https://davflare.com/ko/ai-drive/) · [MCP 또는 CLI로 이름 변경 미리 보기](https://davflare.com/ko/guides/ai-file-organization/)

## 빠른 시작

Git과 Node.js 24를 설치하고 프로젝트 루트에서 실행하세요. 직접 선택한 비공개 스토리지에 파일을 보관합니다. 저장 공간과 요청에는 비용이 발생할 수 있습니다.

### Cloudflare Workers + R2

R2를 켜고 비공개 버킷을 `BUCKET` 으로 바인딩합니다. `WEBDAV_USERNAME` 과 `WEBDAV_PASSWORD` 를 보안 비밀로 설정하세요. 배포 후 `/#/setup` 에 로그인해 업로드와 다운로드를 테스트합니다.

기본 배포는 Workers + R2입니다. 기존 Pages 또는 R2 단독 환경은 그대로 사용할 수 있습니다. 검색 속도를 높이려면 D1만 추가하세요. 다른 도구도 버킷에 직접 쓴다면 Worker에서 Cloudflare Queues를 통해 R2 알림을 받을 수 있습니다. [선택적 색인 동기화 설정](docs/worker-index-sync.md)

[배포 가이드](https://davflare.com/ko/guides/deploy-cloudflare-workers/) · [Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

### Cloudflare Pages

아래 명령으로 로컬 빌드를 확인합니다. 마법사에서 프로젝트와 버킷 이름을 바꾸고 내용을 확인한 후에만 `--apply` 를 사용하세요.

```sh
npm ci
npm run deploy:guided -- --check-build --project=my-davflare --bucket=my-davflare
```

[배포 가이드](docs/self-host.md#cloudflare-pages)

### Docker + S3

전용 비공개 버킷을 준비하고 가이드에 따라 `deployment/.env` 를 만듭니다. `http://localhost:8080` 에서 테스트한 후 HTTPS로 공개하세요.

[배포 가이드](https://davflare.com/ko/guides/docker-s3/)

## 브라우저 확장 프로그램

일반판 `davflare-extension.zip` 또는 새 탭을 대체하는 `davflare-bookmark-newtab.zip` 을 다운로드하고 압축을 풉니다. `chrome://extensions/` 에서 개발자 모드를 켜고 `manifest.json` 이 있는 폴더를 불러옵니다.

설정에서 로컬 체험을 선택합니다. 공개 페이지에서 `Alt+Shift+S` 로 저장하고 `Alt+Shift+F` 로 검색합니다. 데이터는 현재 브라우저 프로필에 저장됩니다. 제거하거나 데이터를 지우기 전에 JSON으로 내보내세요.

[브라우저 확장 프로그램](extension/README.ko.md) · [개인정보 처리방침](docs/extension-privacy.ko.md)

### 독립 WebDAV

전체 HTTPS 루트를 입력하세요. `/webdav/` 는 추가되지 않습니다. Basic, MKCOL, ETag, 조건부 쓰기가 필요합니다. 기기마다 같은 계정과 폴더를 사용하세요.

[동기화 가이드](https://davflare.com/ko/guides/webdav-bookmark-sync/) · [rclone](https://davflare.com/ko/guides/webdav-server/)

## 도움말과 후원

연결에 실패하면 주소, 권한, 인증 정보를 확인하세요. 문제를 제보할 때 비공개 주소, 파일명, 키를 가리세요. 모든 기능은 무료이며 후원은 선택 사항입니다.

[문제 신고](https://github.com/fanchenggang/Davflare/issues) · [후원](https://davflare.com/sponsor/?lang=ko) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)
