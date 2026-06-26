# キャロッツ 操作ヘルプ（独立Webアプリ）

事務員向け「キャロッツ操作ヘルプ」を、Claude の外で動く独立 Web アプリにしたものです。
現場・社内から **QRコード** で開けます。

```
[スマホ/PC ブラウザ]
   │  GitHub Pages（静的フロント・合言葉ゲート）
   │  https://tanaka254.github.io/<repo>/
   ▼  POST { messages } + ヘッダ x-app-passcode
[Cloudflare Workers プロキシ]   ← APIキーはここの Secret だけに置く
   │  x-api-key / anthropic-version / system・model・max_tokens を付与
   ▼
[api.anthropic.com /v1/messages]  （claude-sonnet-4-6 / max_tokens 1024）
```

**設計上の要点**
- APIキーはフロントに出さない。Worker の Secret (`ANTHROPIC_API_KEY`) だけに保持。
- `model` / `max_tokens` / `system`（キャロッツ知識ベース）は **Worker 側で固定**。フロントは会話履歴 `messages` のみ送る → エンドポイントの悪用・想定外課金を防ぐ。
- CORS は公開フロントのオリジンだけ許可。合言葉（`APP_PASSCODE`）＋ 簡易レート制限（IP/分）。

---

## ディレクトリ

```
carrots-help-app/
├─ frontend/            静的フロント（Vite + React + Tailwind v4）
│  └─ src/App.jsx       UI（合言葉ゲート・プロキシfetch）
├─ worker/              Cloudflare Workers プロキシ
│  ├─ src/index.js      ← 知識ベース(system) はここ。更新もここを編集
│  ├─ wrangler.toml     vars（ALLOWED_ORIGIN / モデル / レート上限）
│  └─ .dev.vars.example ローカル開発用シークレットの雛形
├─ .github/workflows/deploy.yml   Pages 自動デプロイ
└─ README.md            このファイル
```

---

## 前提アカウント・ツール

- **Anthropic**：API キー発行用（console.anthropic.com）。※現在の Claude Code はサブスク認証のため、既存の API キーは無い。新規発行が必要。
- **Cloudflare**：無料アカウント（Workers 無料枠で可）。
- **GitHub**：`tanaka254`。Pages 公開に使用。
- ローカル：Node.js 18+（確認済み: v24）。`wrangler` は `npx` 経由で使えるので個別インストール不要。

---

## デプロイ手順

### Step A. Anthropic API キーを発行（社長／管理者）
1. https://console.anthropic.com → **API Keys** → **Create Key**。
   用途別に新規キーを作る（名前例：`carrots-help-proxy`）。
2. **Billing → Spending limits** で月の上限額を設定（例：月 $10 など）。万一の暴走に備える。
3. 表示された `sk-ant-...` を控える。**この値はリポジトリに書かない。** Worker の Secret にだけ入れる（Step B）。

### Step B. Cloudflare Workers（プロキシ）をデプロイ
```bash
cd carrots-help-app/worker

# 1) Cloudflare にログイン（ブラウザが開く）
npx wrangler login

# 2) シークレット登録（プロンプトに貼り付け。リポジトリには残らない）
npx wrangler secret put ANTHROPIC_API_KEY     # Step A のキー
npx wrangler secret put APP_PASSCODE          # 現場に配る合言葉（例: en-carrots-2026）

# 3) デプロイ
npx wrangler deploy
```
- 出力される公開URL（例 `https://carrots-help-proxy.<account>.workers.dev`）を控える → **これが VITE_PROXY_URL**。
- `wrangler.toml` の `ALLOWED_ORIGIN` は GitHub Pages のオリジン（`https://tanaka254.github.io`）。
  ユーザーサイトのオリジンはパスを含まないのでこのままでOK。独自ドメインにするなら変更して再 `deploy`。
- モデルやレート上限は `wrangler.toml` の `[vars]` で調整（`ANTHROPIC_MODEL` を `claude-haiku-4-5` にすればコスト優先）。

### Step C. フロントを GitHub Pages へ公開
**方法1：GitHub Actions（推奨・自動）**
1. このフォルダを `tanaka254` の新規リポジトリ（例 `carrots-help`）に push。
2. リポジトリ **Settings → Pages → Build and deployment → Source = GitHub Actions**。
3. **Settings → Secrets and variables → Actions → Variables → New variable**
   - `VITE_PROXY_URL` = Step B の Worker 公開URL。
4. `main` に push（または Actions を手動実行）すると `.github/workflows/deploy.yml` がビルド＆公開。
   公開URL例：`https://tanaka254.github.io/carrots-help/`

**方法2：手元でビルドして公開**
```bash
cd carrots-help-app/frontend
npm ci
VITE_PROXY_URL="https://carrots-help-proxy.<account>.workers.dev" npm run build
# dist/ の中身を gh-pages ブランチ等に公開（Pages の Source をそのブランチに）
```

### Step D. QRコードを作る（現場配布用）
公開URLが確定したら：
```bash
npx --yes qrcode "https://tanaka254.github.io/carrots-help/" -o carrots-qr.png
```
`carrots-qr.png` を印刷して事務所・現場に掲示。

---

## 動作確認チェックリスト
- [ ] 公開URLを開く → 合言葉ゲートが出る。正しい合言葉で入れる／違うと弾かれる。
- [ ] 「新しい利用者を登録したい」等を送る → 数秒で手順が返る。
- [ ] ブラウザの**ソース表示・Networkタブ**で `sk-ant` や `api.anthropic.com` が**出ていない**こと（送信先は Worker のURLのみ）。
- [ ] 別オリジン（例：ローカルのhtml）から Worker を叩くと CORS で弾かれること。
- [ ] 短時間に連投すると 429（レート制限）になること。

---

## 運用メモ
- **知識ベースの更新**：`worker/src/index.js` の `SYSTEM_PROMPT` を編集 → `npx wrangler deploy`。フロントの再ビルドは不要。
- **合言葉の変更**：`npx wrangler secret put APP_PASSCODE` で上書き → 即時反映。新しい合言葉を現場へ周知。
- **キーのローテーション**：console で新キー発行 → `wrangler secret put ANTHROPIC_API_KEY` で差し替え → 旧キー失効。
- **コスト管理**：Anthropic の spending limit と、`RATE_LIMIT_PER_MIN`（wrangler.toml）で二重に抑える。
- **レート制限の注意**：現状はアイソレート内メモリのベストエフォート。厳密な全体制限が必要になったら Workers KV / Durable Objects 化する。

## セキュリティ注意
- `ANTHROPIC_API_KEY` と `APP_PASSCODE` は **Secret / `wrangler secret` のみ**。`.gitignore` で `.dev.vars`・`.env`・`*.png` を除外済み。コミット前に `git status` で混入が無いか確認。
- 合言葉はあくまで簡易な抑止。機密情報はやり取りしない前提で運用する。
