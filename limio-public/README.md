# Lumio 公開用チャット

Node.js 20 以降で動きます。ファイル操作やコード実行機能はありません。

## Render で試す

1. このフォルダのファイルを Git リポジトリに置きます。APIキーや .env は追加しないでください。
2. Render の New → Web Service でリポジトリを選びます。
3. Build Command を `npm install`、Start Command を `node server.js` に設定します。
4. Environment に `GROQ_API_KEY` を追加します。以前コードに保存したキーは無効化し、新しいキーを使ってください。
5. 無料プランなど希望するプランの条件を確認してデプロイします。Render が発行する onrender.com の URL で動作確認できます。

公式ガイド https://render.com/docs/web-services

## チャット履歴

左上の三本線から「新しいチャット」と過去の会話を開けます。
ページを開き直すと新しいチャットが表示されます。履歴は同じブラウザの保存領域に残ります。
履歴の × から個別に削除できます。ブラウザのサイトデータを消すと履歴も消えます。
別の端末やブラウザとの同期はありません。

## 独自アドレス

limio.opik.net を使うには、その名前の利用権と DNS 設定権限が必要です。
Render の Custom Domains に名前を追加し、表示される DNS 設定を DNS 管理画面で設定します。
環境変数 `PUBLIC_HOST` に `limio.opik.net` を設定して再起動します。
HTTPS が有効になったことを確認してください。
公式ガイド https://render.com/docs/custom-domains

## 利用制限

この試用版は全利用者合計で 1 分に 8 回、24 時間に 60 回、同時に 2 件まで受け付けます。
制限はプロセス内のメモリに保存され、再起動でリセットされます。複数インスタンス間では共有されません。
Groq の料金や利用枠は別途適用されます。公開規模を広げる場合は永続的な制限、認証、監視、費用管理を検討してください。
会話は回答生成のため Groq に送信されます。

## ローカル起動

PowerShell で以下を実行します。

    $secret = Read-Host "Groq API key" -AsSecureString
    $env:GROQ_API_KEY = [System.Net.NetworkCredential]::new("", $secret).Password
    node server.js

ブラウザで http://127.0.0.1:3210 を開きます。
