# Claude 또는 Cursor에서 MCP로 파일 관리

예시 파일 목록과 정리 계획을 확인한 후 변경을 승인하세요.

## 전용 키 만들기

설정에서 API 키와 MCP를 켜고 신뢰할 수 있는 클라이언트마다 키를 발급합니다. 주소는 `https://drive.example.com/mcp` 형식입니다. 파일명에도 민감한 정보가 없는 예시를 사용하세요.

## 클라이언트 설정

프로세스 환경에 `DAVFLARE_API_KEY` 를 설정하고 파일의 참조를 유지합니다. Cursor는 `mcp.json`, Claude Desktop은 `claude_desktop_config.json` 과 `mcp-remote`, Node.js, npx를 사용합니다. Davflare 항목만 추가한 후 재시작하고 `tools/list` 를 확인합니다.

[Claude / Cursor](https://github.com/fanchenggang/Davflare/tree/main/agents/examples/mcp-export)

## 읽기부터 테스트

Demo 폴더의 PDF 경로와 크기, 연도별 정리안을 요청합니다. 웹과 대조하고 이동, 삭제, 공유 도구 호출은 각각 확인하세요. 프롬프트만으로 권한을 제한할 수 없습니다.

## 문제 해결

MCP 설정, 주소 및 로그를 확인합니다. `401` 이면 프로세스의 키 접근 여부를 확인하세요. 사용을 중단한 키는 폐기합니다.
