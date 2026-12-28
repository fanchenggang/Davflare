# PicGo로 Markdown 이미지를 R2에 게시

Davflare에 화면 캡처를 올리고 블로그나 노트에 공개 링크를 삽입합니다.

## 이미지 도메인 연결

동일한 Worker에 `images.example.com` 을 추가합니다. `SITES_HOST` 에 호스트 이름만 넣고 다시 배포하세요. 로그인용 `drive.example.com` 은 별도로 유지합니다.

## 브라우저 테스트

이미지 호스팅을 켜고 민감한 정보를 가린 화면을 붙여넣습니다. Markdown을 복사해 시크릿 창에서 엽니다. 링크가 있으면 누구나 볼 수 있습니다.

## PicGo 설정

전용 API 키를 발급하고 소스를 압축 해제합니다. `picgo-plugin-davflare` 폴더를 로컬 플러그인으로 가져옵니다. Site URL에 `https://drive.example.com` 과 키를 입력하고 업로더로 Davflare를 선택합니다.

[picgo-plugin-davflare](https://github.com/fanchenggang/Davflare/tree/main/picgo-plugin-davflare)

## 깨진 링크

업로드는 드라이브의 `/api/images` 로 전송됩니다. 키와 기능 설정을 확인하세요. `https://images.example.com/i/{id}` 에서 404가 발생하면 도메인, Worker와 `SITES_HOST` 를 대조합니다.

## Markdown 미리보기

새 노트에 이미지 링크를 붙이고 다른 기기에서 확인하세요. 로컬 경로는 원래 기기에서만 작동합니다. 시크릿 창에서는 보이는데 미리보기가 비면 편집기의 외부 이미지 설정을 확인하세요.
