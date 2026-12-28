# Davflare · 권한 및 개인정보

[브라우저 확장 프로그램](../extension/README.ko.md) · [Chrome Web Store](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md) · [English / 简体中文](extension-privacy.md)

확장 프로그램은 탭 주소와 제목을 읽어 저장 여부를 로컬에서 확인합니다. Chrome 북마크 읽기와 쓰기에는 별도 권한이 필요합니다. 패널, 캡처, 링크 검사는 허용한 사이트에서 사용하며 Chrome에서 권한을 철회할 수 있습니다. 개발자에게 분석 또는 광고 데이터를 보내지 않으며 데이터를 판매하거나 광고, 신용 평가, 무관한 목적으로 사용하지 않습니다.

로컬 모드는 북마크, 작업 공간, 규칙과 스냅샷을 IndexedDB에 저장합니다. 모드를 바꿔도 자동으로 올리지 않습니다. 연결 후 확인하여 가져와도 로컬 사본은 유지됩니다. 지정한 HTTPS 서버를 사용하며 루프백은 HTTP도 허용합니다. 인증 정보는 기기에서 암호화하고 Chrome 동기화에서 제외합니다. 서버는 IP, 요청, 저장한 링크, 메모, 표지, 작업 공간 및 스냅샷을 처리할 수 있습니다. Davflare 모드는 경로와 쿼리를 제외한 출처 및 브라우저에 캐시된 아이콘도 동기화합니다.

화면 캡처, 페이지 내용과 파일명에 개인 정보가 있을 수 있습니다. 스냅샷은 원본 사이트 리소스를 불러올 수 있습니다. 공개 링크의 범위를 확인하세요. 외부 AI는 설정 및 확인 후에만 모델 이름, 선택한 제목과 태그를 받으며 의미 검색 시 검색어도 받습니다. 키는 현재 대화 상자에서만 사용합니다. 제공자의 보관 정책을 확인하세요.

캐시, 초안, 열람 기록과 대기 항목이 디스크에 남고 재연결 시 전송을 재시도할 수 있습니다. Chrome은 주소, 폴더와 설정을 동기화할 수 있습니다. 확장 프로그램을 제거하면 로컬 저장소만 삭제됩니다. 서버, 백업, 내보낸 파일, Chrome 북마크 및 외부 서비스 데이터는 별도로 삭제하세요.

[문제 신고](https://github.com/fanchenggang/Davflare/issues) · [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
