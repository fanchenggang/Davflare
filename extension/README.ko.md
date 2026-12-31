# Davflare · 브라우저 확장 프로그램

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · **한국어** · [Deutsch](README.de.md) · [Русский](README.ru.md)

← [Davflare](../README.ko.md) · [공식 사이트](https://davflare.com/ko/) · [데모](https://davflare.com/ko/demo/) · [배포 가이드](https://davflare.com/ko/deploy/) · [다운로드](https://github.com/fanchenggang/Davflare/releases/latest)

## 설치와 로컬 체험

일반판 `davflare-extension.zip` 또는 새 탭을 대체하는 `davflare-bookmark-newtab.zip` 을 다운로드하고 압축을 풉니다. `chrome://extensions/` 에서 개발자 모드를 켜고 `manifest.json` 이 있는 폴더를 불러옵니다.

설정에서 로컬 체험을 선택합니다. 공개 페이지에서 `Alt+Shift+S` 로 저장하고 `Alt+Shift+F` 로 검색합니다. 데이터는 현재 브라우저 프로필에 저장됩니다. 제거하거나 데이터를 지우기 전에 JSON으로 내보내세요.

## Davflare

R2를 켜고 비공개 버킷을 `BUCKET` 으로 바인딩합니다. `WEBDAV_USERNAME` 과 `WEBDAV_PASSWORD` 를 보안 비밀로 설정하세요. 배포 후 `/#/setup` 에 로그인해 업로드와 다운로드를 테스트합니다.

[배포 가이드](https://davflare.com/ko/guides/deploy-cloudflare-workers/)

## 독립 WebDAV

전체 HTTPS 루트를 입력하세요. `/webdav/` 는 추가되지 않습니다. Basic, MKCOL, ETag, 조건부 쓰기가 필요합니다. 기기마다 같은 계정과 폴더를 사용하세요.

[동기화 가이드](https://davflare.com/ko/guides/webdav-bookmark-sync/)

## 권한 및 개인정보

확장 프로그램은 탭 주소와 제목을 읽어 저장 여부를 로컬에서 확인합니다. Chrome 북마크 읽기와 쓰기에는 별도 권한이 필요합니다. 패널, 캡처, 링크 검사는 허용한 사이트에서 사용하며 Chrome에서 권한을 철회할 수 있습니다. 개발자에게 분석 또는 광고 데이터를 보내지 않으며 데이터를 판매하거나 광고, 신용 평가, 무관한 목적으로 사용하지 않습니다.

[개인정보 처리방침](../docs/extension-privacy.ko.md) · [Chrome Web Store](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md)

## 도움말과 후원

연결에 실패하면 주소, 권한, 인증 정보를 확인하세요. 문제를 제보할 때 비공개 주소, 파일명, 키를 가리세요. 모든 기능은 무료이며 후원은 선택 사항입니다.

[문제 신고](https://github.com/fanchenggang/Davflare/issues) · [후원](https://davflare.com/sponsor/?lang=ko) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)
