# 課題ナビ

課題の締切と作業時間を整理し、次に取り組む課題を選ぶためのサーバーサイドWebアプリです。
Webアプリケーション開発3の最終課題として制作しました。

会員登録なしで利用でき、同じブラウザで課題を管理できます。別のブラウザや端末へのデータ引き継ぎには対応していません。

- Webアプリ: https://kadai-navi.onrender.com/
- GitHub: https://github.com/kim-haru/kadai-navi

## 機能

- 課題名・授業名・締切・想定作業時間・メモの登録、編集、削除
- 完了・未完了の切り替え
- 締切順の一覧と「期限切れ」「今日締切」「あと○日」の表示（日本時間）
- 「30分以内」「60分以内」で終わる課題の絞り込み
- 未完了の件数と作業時間の合計
- PostgreSQLへの保存と、Cookieによるブラウザごとのデータの分離

## 授業で学んだ技術との対応

| 技術 | このアプリでの使い方 |
| --- | --- |
| Node.jsのhttpモジュール | HTTPサーバー、URLとメソッドによる処理の分岐 |
| HTMLフォーム・GET・POST | 一覧の絞り込み、登録・更新・削除 |
| Pug | サーバーでHTMLを生成 |
| PostgreSQL・Prisma | 課題の保存・取得・更新・削除 |
| Cookie | 利用者の識別 |
| XSS・CSRF対策 | Pugのエスケープ、フォームのトークン照合 |
| Render | Webアプリとデータベースの公開 |

ReactやExpressなどのフレームワークは使わず、授業のHTTPサーバーと同じ構成にしました。
フォーム送信後はサーバーで処理して一覧へ移動します。ブラウザ側のJavaScriptは使用していません。

## コードの構成

| ファイル | 役割 |
| --- | --- |
| `index.js` | サーバーの起動、CSSの配信、エラー処理 |
| `tasks-handler.js` | Cookieの確認、URLごとの処理、入力検証、DB操作 |
| `handler-util.js` | Pugの表示、リダイレクト、フォームの受信、締切の計算 |
| `prisma/schema.prisma` | 利用者と課題のテーブル定義 |
| `views/` | 各画面のPugテンプレート |
| `public/style.css` | スマートフォンにも対応する画面のスタイル |
| `test/app.test.js` | ローカルでの動作確認用。公開アプリの実装には不要 |

## ローカルでの起動

Node.js 22とDockerが必要です。

```sh
npm ci --include=dev
cp .env.example .env
docker compose up -d db
npm run build
npm run db:push
npm start
```

ブラウザで `http://localhost:8000` を開きます。
`.env`には接続情報を保存します。GitHubにはアップロードしません。

別のターミナルで以下を実行すると、起動済みのローカルアプリに対して動作確認できます。

```sh
npm test
```

テストは専用の利用者を作り、終了時にその利用者と課題だけを削除します。
ローカル用のデータベースを使用してください。

## Renderでの公開設定

- Runtime: Node / Node.js 22
- Build: `npm ci --include=dev && npm run build && npm run db:push && npm prune --omit=dev`
- Start: `npm start`
- 環境変数: `NODE_ENV=production`、`DATABASE_URL=PostgreSQLの接続URL`
- Health Check Path: `/health`

PrismaのCLIは、テーブルとクライアントを用意するためにビルド時に使用します。
新規環境をまとめて用意するための`render.yaml`も同梱しています。

## 保存について

会員登録は不要です。推測しにくい利用者番号をCookieに保存し、サーバー側の課題と照合します。
Cookieの有効期限は最終利用から30日です。Cookieの削除、別のブラウザ・端末への変更、有効期限切れの場合、以前の課題にはアクセスできません。

利用者番号とCSRFトークンの発行にはNode.js標準の`crypto`を使用しています。
更新・削除時には利用者番号も確認し、他の利用者の課題を変更できないようにしています。
ログインによる本人確認や端末間の同期は実装していません。

Renderの無料Webサービスは、しばらく利用しないと停止するため、初回表示に時間がかかることがあります。
今回使用する無料PostgreSQLの期限は2026年12月27日です。期限後も使う場合は、期限前のDB移行またはプラン変更が必要です。
