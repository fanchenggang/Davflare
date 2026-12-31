# Davflare · ブラウザー拡張機能

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · **日本語** · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

← [Davflare](../README.ja.md) · [公式サイト](https://davflare.com/ja/) · [デモ](https://davflare.com/ja/demo/) · [デプロイ手順](https://davflare.com/ja/deploy/) · [ダウンロード](https://github.com/fanchenggang/Davflare/releases/latest)

## インストールとローカル体験

通常版 `davflare-extension.zip` または新しいタブを置き換える `davflare-bookmark-newtab.zip` をダウンロードして展開します。`chrome://extensions/` でデベロッパーモードを有効にし、`manifest.json` のあるフォルダーを読み込みます。

設定でローカルモードを選びます。公開ページで `Alt+Shift+S` を押して保存し、`Alt+Shift+F` で検索します。データは現在のプロファイルに保存されます。アンインストールやデータ削除の前に JSON に書き出してください。

## Davflare

R2 を有効にし、非公開バケットを `BUCKET` としてバインドします。`WEBDAV_USERNAME` と `WEBDAV_PASSWORD` をシークレットに設定します。公開後は `/#/setup` にログインし、送受信を試します。

[デプロイ手順](https://davflare.com/ja/guides/deploy-cloudflare-workers/)

## 単独の WebDAV

HTTPS の完全なルートを指定します。`/webdav/` は追加されません。Basic、MKCOL、ETag、条件付き書き込みが必要です。端末間で同じアカウントとフォルダーを使います。

[同期ガイド](https://davflare.com/ja/guides/webdav-bookmark-sync/)

## 権限とプライバシー

拡張機能はタブの URL とタイトルを読み、保存状態をローカルで確認します。Chrome ブックマークの読み書きには追加の許可が必要です。パネルやキャプチャ、リンクの確認は許可したサイトで行います。権限は Chrome で取り消せます。開発者に解析・広告データを送信せず、データの販売や広告、信用評価、無関係な目的への利用は行いません。

[プライバシーポリシー](../docs/extension-privacy.ja.md) · [Chrome Web Store](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md)

## サポートと支援

接続できない場合は URL、権限、認証情報を確認します。報告には非公開 URL、ファイル名、キーを載せないでください。全機能は無料で、支援は任意です。

[問題を報告](https://github.com/fanchenggang/Davflare/issues) · [支援する](https://davflare.com/sponsor/?lang=ja) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)
