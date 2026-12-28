# Windows와 macOS에서 rclone으로 WebDAV 마운트

탐색기나 Finder로 파일을 봅니다. 처음에는 읽기 전용으로 연결하세요.

## 연결 확인

[rclone 설정](../webdav-server/) 후 `rclone lsf davflare:`를 실행하세요. 실패하면 드라이버 설치 전에 [연결 오류](../webdav-errors/)를 해결하세요.

## Windows와 WinFsp

[공식 안내](https://rclone.org/commands/rclone_mount/)에 따라 WinFsp를 설치하고 빈 드라이브 문자를 선택하세요. 탐색기와 같은 사용자 세션에서 실행하세요.

```powershell
rclone mount davflare: X: --read-only
```

## macOS와 macFUSE

마운트를 지원하는 rclone과 macFUSE를 사용합니다. 새 빈 폴더를 만드세요. 이미 있으면 두 명령에서 모두 이름을 바꾸세요.

```sh
mkdir "$HOME/Davflare-test" &&
  rclone mount davflare: "$HOME/Davflare-test" --read-only
```

## 확인 및 연결 해제

터미널을 열어 둔 채 작은 파일을 웹 사본과 비교합니다. 파일을 닫고 터미널에서 Ctrl+C를 누릅니다. 연결이 끊겨도 웹 파일은 남아 있어야 합니다.
