# Davflare · 権限とプライバシー

[ブラウザー拡張機能](../extension/README.ja.md) · [Chrome Web Store](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md) · [English / 简体中文](extension-privacy.md)

拡張機能はタブの URL とタイトルを読み、保存状態をローカルで確認します。Chrome ブックマークの読み書きには追加の許可が必要です。パネルやキャプチャ、リンクの確認は許可したサイトで行います。権限は Chrome で取り消せます。開発者に解析・広告データを送信せず、データの販売や広告、信用評価、無関係な目的への利用は行いません。

ローカルモードではブックマーク、ワークスペース、ルール、スナップショットを IndexedDB に保存します。モード変更による自動送信はありません。接続後に確認して取り込めますが、ローカルのコピーは残ります。接続は指定した HTTPS サーバーを使い、ループバックでは HTTP も使えます。認証情報は端末で暗号化し、Chrome 同期に含めません。サーバーは IP、リクエスト、保存したリンク、メモ、表紙、ワークスペース、スナップショットを処理できます。Davflare ではページのパスや検索パラメーターを除いたオリジンとキャッシュ済みアイコンも同期します。

画面、ページの内容、ファイル名には私的情報が含まれ得ます。スナップショットは元サイトの資源を読み込むことがあります。公開リンクの範囲を確認してください。外部 AI には設定と確認後にモデル名、選んだタイトルとタグ、意味検索では検索文も送信されます。キーの利用は現在のダイアログ内のみです。提供元の保持方針を確認してください。

キャッシュ、下書き、閲覧記録、保留データは端末に残り、再接続時に送信を再試行します。Chrome は接続先やフォルダー、設定を同期する場合があります。アンインストールはローカル領域のみ削除します。サーバー、バックアップ、出力ファイル、Chrome ブックマーク、外部サービスのデータは別途削除してください。

[問題を報告](https://github.com/fanchenggang/Davflare/issues) · [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
