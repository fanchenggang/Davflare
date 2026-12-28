# Claude や Cursor から MCP でファイル管理

変更を許可する前に、サンプルの一覧と整理案を確認します。

## 専用キーを作成

設定で API キーと MCP を有効にし、信頼できるクライアントごとにキーを発行します。接続例は `https://drive.example.com/mcp` です。ファイル名にも個人情報がないサンプルを使います。

## 設定をインポート

環境変数 `DAVFLARE_API_KEY` への参照を残します。Cursor は `mcp.json`、Claude Desktop は `claude_desktop_config.json` と `mcp-remote`、Node.js、npx を使います。Davflare の項目だけを追加し、再起動して `tools/list` を確認します。

[Claude / Cursor](https://github.com/fanchenggang/Davflare/tree/main/agents/examples/mcp-export)

## 最初は読み取りのみ

Demo 内の PDF のパス、サイズ、年別の整理案を依頼し、ウェブ版と照合します。指示文だけでは権限を制限できません。移動、削除、公開共有の呼び出しは個別に確認します。

## 接続トラブル

MCP 設定、URL、ログを確認します。`401` の場合はプロセスがキーを読めるか確認します。利用終了時はキーを失効させます。
