# WebDAV で Chrome と Edge のブックマークを同期

2 台のパソコンで Davflare や既存の WebDAV を使い、タグやメモを共有します。

## 拡張機能を導入

通常版か新しいタブ版を展開します。`chrome://extensions/` でデベロッパーモードを有効にし、`manifest.json` のあるフォルダーを読み込みます。

[davflare-extension.zip · davflare-bookmark-newtab.zip](https://github.com/fanchenggang/Davflare/releases/latest)

## 接続先を選ぶ

Davflare では `https://drive.example.com` と認証情報を指定します。単独の WebDAV では HTTPS の完全なルートを入力します。`/webdav/` は追加されません。Basic、MKCOL、ETag、条件付き書き込みが必要です。ホストを許可し両端末で同じアカウントと `bookmarks` を使います。

## 同期を検証

公開ページを `Alt+Shift+S` で保存してタグを付けます。別の端末で `Alt+Shift+F` を使って検索し、メモを編集して元の端末で更新します。

## オフラインの変更

拡張機能には独立したライブラリがあります。Chrome からの取り込み前にバックアップします。再接続時は保留項目を確認し、競合時はリモート版を読み込んで下書きと比較します。

## Edge で同じライブラリを開く

`edge://extensions/` で開発者モードを有効にし、展開したフォルダーを読み込みます。Chrome で保存したリンクの送信を待ち、Edge の拡張機能で確認します。空ならインポートの前に接続方式、サイトの権限、フォルダーを比較します。標準のお気に入りは自動更新されません。
