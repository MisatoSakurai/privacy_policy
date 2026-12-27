# App Store プライバシーポリシー

App Store 提出用のプライバシーポリシーを、GitHub Pages で公開するための静的HTML雛形です。アプリごとに `policy.json` を追加すると、同じ構成のページを増やせます。

## できること

- アプリごとの公開URLを作れます（例: `/apps/example/`）
- Apple のガイドライン 5.1.1(i) で求められる項目を最初から含めています
  - 取得するデータ、取得方法、利用目的
  - 第三者提供時の同等の保護
  - 保存期間、削除、同意の撤回
- 日本語 / 英語を切り替えられます
- 本文はHTMLに直接書かれるので、JavaScript が無効でも読めます

## 新しいアプリを追加する

1. `template/policy.json` を `apps/新しいアプリのslug/policy.json` にコピーします。
2. `slug` をフォルダ名と同じ値にします。英小文字とハイフンだけを使います。
3. アプリ名、開発者名、連絡先、取得データ、権限、第三者SDK を実際の内容に合わせて書き換えます。
4. 公開する場合は `"published": true` にします。
5. HTML を生成します。

```bash
node scripts/generate.mjs
```

6. 生成された `index.html` と `apps/*/index.html` をコミットして GitHub に push します。

App Store Connect には、次のようなURLを登録します。

```text
https://<GitHubユーザー名>.github.io/<リポジトリ名>/apps/<slug>/
```

## ローカルで確認する

```bash
node scripts/generate.mjs
python3 -m http.server 8080
```

ブラウザで `http://localhost:8080` を開きます。

## GitHub Pages で公開する

このリポジトリは静的ファイルだけで公開できます。

1. GitHub にリポジトリを作成して push します。
2. **Settings > Pages** を開きます。
3. 公開方法は次のどちらかです。
   - **Deploy from a branch**: `main` / `/ (root)`
   - **GitHub Actions**: 同梱の `.github/workflows/pages.yml` を使う

公開後、審査担当者がログインなしでページを開けることを確認してください。

## 記入時の注意

- App Store Connect のプライバシー回答と、このページの記載を一致させてください。
- 使っていない権限、SDK、データ項目は削除してください。
- 連絡先メールアドレスは、実際に受信できるものにしてください。
- この雛形は一般的な記載項目を揃えたものであり、法的助言ではありません。
