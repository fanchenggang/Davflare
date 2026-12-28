# PicGo で Markdown 画像を R2 に送信

Davflare に画像をアップロードし、公開リンクをブログやノートに貼り付けます。

## 画像ドメインを設定

同じ Worker に `images.example.com` を追加し、ホスト名のみを `SITES_HOST` に設定して再デプロイします。ドライブは別の `drive.example.com` を使います。

## ブラウザーでテスト

画像公開を有効にし、機密情報を除いた画像を貼り付けます。Markdown リンクをコピーしてプライベートウィンドウで確認します。リンクを知っている人なら誰でも閲覧できます。

## PicGo の設定

専用 API キーを作成します。ソースを展開し、`picgo-plugin-davflare` フォルダーをローカルプラグインとして取り込みます。Site URL は `https://drive.example.com` にし、キーを入力して Davflare を選びます。

[picgo-plugin-davflare](https://github.com/fanchenggang/Davflare/tree/main/picgo-plugin-davflare)

## 画像が表示されない場合

送信先はドライブの `/api/images` です。キーと機能設定を確認します。`https://images.example.com/i/{id}` で 404 なら、ドメインが同じ Worker に接続され `SITES_HOST` と一致するか確認します。

## Markdown で確認

新しいノートに画像リンクを貼り、別の端末で表示します。ローカルパスは元の端末専用です。プライベートウィンドウでのみ開く場合は、エディターの外部画像設定を確認します。
