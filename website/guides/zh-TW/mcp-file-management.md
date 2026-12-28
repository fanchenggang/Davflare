# 在 Claude 或 Cursor 透過 MCP 管理檔案

讓助手先列出範例檔案，再由你核准調整計畫。

## 建立專用金鑰

在設定中啟用 API 金鑰與 MCP。每個可信用戶端各建一組，端點如 `https://drive.example.com/mcp`。僅用可公開的範例，檔名也可能含個資。

## 匯出設定

保留設定檔中的 `DAVFLARE_API_KEY` 參照，在用戶端環境設定值。Cursor 使用 `mcp.json`，Claude Desktop 使用 `claude_desktop_config.json` 和 `mcp-remote`，須能執行 Node.js 和 npx。只合併 Davflare 項目，重新啟動後確認 `tools/list`。

[Claude / Cursor](https://github.com/fanchenggang/Davflare/tree/main/agents/examples/mcp-export)

## 先唯讀測試

請助手列出 Demo 中 PDF 的路徑與大小，按年份提出分類，不要直接變更。與網頁版比對並逐一檢查移動、刪除和公開分享的工具呼叫。提示詞無法強制限制權限。

## 連線錯誤

檢查 MCP 開關、端點和日誌。遇到 `401` 確認程序能取得金鑰。停用裝置時撤銷金鑰。
