# OpenTradeView（日本語版）

<p align="center">
  <strong>日本株（東証・日経225）・米国株（23×5 夜間取引対応）・先物・FX・OKX 暗号資産に対応したセルフホスト型 TradingView 代替チャート＆クオンツ端末。</strong>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/lightweight--charts-v5-2962FF" alt="lightweight-charts v5" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose" />
</p>

---

**OpenTradeView（日本語版）** は、[wangw0922/OpenTradeView](https://github.com/wangw0922/OpenTradeView) を元に日本語環境向けに移植・拡張した、有料の市場データ API キー不要で動作する個人向けマルチアセット・チャート分析、Pine Script / Python バックテスト、24/7 アラート、ペーパートレード＆自動クオンツ端末です。

> **互換性について**: 既存のデプロイ環境との互換性を維持するため、バックエンド環境変数接頭辞（`OPENVIEW_*`）、コンテナ名（`openview-backend`, `openview-web`）、SQLite DB パス（`openview.db`）はオリジナル構成を引き継いでいます。

---

## 日本語環境向けの主なローカライズ・拡張点

- **完全日本語 UI ＆ 日本語フォント対応**: 全コンポーネント・42種の内蔵インジケーター・62種の描画ツール・Pine Script 入力パラメータ辞書（ASM Pro 含む）・エラーメッセージ・ドキュメントを自然な日本の金融・トレード用語へ翻訳。
- **日本時間（JST / `Asia/Tokyo`）標準対応**: チャート時間軸・クロスヘア・ステータスバー時計・アラート/クオンツ通知のタイムスタンプをデフォルトで `Asia/Tokyo (JST)`・`ja-JP` 形式で表示（米国東部時間 `ET` やローカル時刻への切替もワンクリック）。
- **日本株（東証・日経225）・USD/JPY ネイティブ収録**:
  - デフォルトウォッチリストに **日経平均株価（`^N225`）・トヨタ（`7203.T`）・ソニーG（`6758.T`）・東京エレクトロン（`8035.T`）・ソフトバンクG（`9984.T`）・三菱UFJ（`8306.T`）・米ドル/円（`USDJPY=X`）** を収録。
  - 東証立会時間（前場 `09:00–11:30`・昼休み `11:30–12:30`・後場 `12:30–15:30 JST`）を認識するセッション分類器を搭載。
  - ヒートマップ（Treemap）およびマーケットスクリーナーに **「日本株コア（東証主力）」(`jp_core`)** プリセットを追加。
- **Slack / Discord Webhook 通知対応**: 既存の Lark/Feishu・Telegram に加え、日本の開発者・トレーダー環境で広く使われる **Slack Incoming Webhook** および **Discord Webhook** によるリアルタイムアラート・クオンツ約定/日次レポート配信と疎通テスト機能を追加（SSRF 対策付き）。

---

## 主な機能

### 1. マルチマーケットリアルタイムデータ ＆ 米国株 23×5 夜間取引対応
- **日本株・指数（東証 TSE / JPX）**: Yahoo Finance 経由で日経225（`^N225`）や東証個別株（`*.T`）をリアルタイム監視・チャート表示。
- **米国株・ETF（23×5 セッションモデル）**: `America/New_York` 夏冬時間自動対応で夜間取引（`21:00–04:00 ET`）・プレ市場・立会中・時間外取引を分類・背景ハイライト表示。BOATS WS ＆ Robinhood `24_5` による夜間履歴自動補完に対応。
- **先物・コモディティ・FX**: `ES=F`, `NQ=F`, `GC=F`, `SI=F`, `CL=F`, `USDJPY=X`, `EURUSD=X` 等を連続追跡。
- **OKX 暗号資産現物 ＆ 無期限先物**: OKX v5 Public REST / WebSocket をネイティブ統合（資金調達率・マーク価格・建玉・24時間売買代金カード付き）。

### 2. 高機能スーパーチャート ＆ 42種内蔵インジケーター
- **lightweight-charts v5 マルチペイン**: O(1) 増分更新対応。21種のチャートスタイル、対数/パーセント/反転軸、ローソク足確定カウントダウン、15種の時間足＋カスタムリサンプリング。
- **62種の永続化描画ツール ＆ マルチチャート同期**: トレンドライン・フィボナッチ・ギャン・エリオット波動・ハーモニック・固定レンジ出来高プロファイル（FRVP）・ロング/ショート損益比ツール・マグネット吸着・Undo/Redo・最大 8 分割レイアウト同期。

### 3. デュアルスクリプトエンジン ＆ バックテスト
- **クライアント側 Pine Script v5/v6（`LuxAlgo/PineTS`）**: 専用 Web Worker で UI をブロックせず実行。`.pine` ドラッグ＆ドロップ、GitHub URL インポート、複数同時マウント、`input.*` 自動日本語フォーム生成、リアルタイム自動再計算。
- **サーバー側 Python サンドボックス（`Backtesting.py`）**: AST 制限付き隔離ワーカーで安全に戦略検証し、資産曲線と売買マーカーをチャートへ重ね描き。

### 4. バーリプレイ・ペーパートレード・マーケットハブ・24/7 アラート
- **未来参照ゼロのバーリプレイ**、**リアルタイム模擬売買（成行/指値/SL/TP）**、**Treemap ヒートマップ**、**マーケットスクリーナー**、**決算・配当・分割カレンダー**、**ニュース集約**、**銘柄メモ**。
- **24/7 アラートエンジン ＆ OKX クオンツコンソール**: 価格・描画ライン突破・RSI/MA/MACD 条件を常時監視し、画面トースト・サウンド・**Slack / Discord / Lark (Feishu) / Telegram** へ即時通知。

---

## クイックスタート

### 方法 1：Docker Compose（推奨）

```bash
cd OpenTradeView.ja
cp .env.example .env
# 任意: .env で OPENVIEW_ACCESS_PASSWORD や SLACK_WEBHOOK_URL / DISCORD_WEBHOOK_URL を設定
docker compose up -d --build
```

起動後、ブラウザで **`http://localhost:8088`** を開きます。市場データ・ウォッチリスト・描画・レイアウト・スクリプト・模擬注文・アラートはすべて `./data/openview.db` に永続化されます。

### 方法 2：ローカル開発環境

**1. バックエンド（Python 3.12+ & FastAPI）**

```bash
cd backend
uv venv --python 3.12
uv pip install -e ".[dev]"
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8088 --reload
```

**2. フロントエンド（React 19 + Vite + TypeScript）**

```bash
cd frontend
npm install
npm run dev
```

ブラウザで **`http://localhost:5173`** を開きます（Vite が `/api` および `/ws` を `:8088` へプロキシします）。

---

## 環境変数一覧

`.env` で設定可能です（[`.env.example`](./.env.example) を参照）。

| 変数名 | デフォルト値 | 説明 |
| :--- | :--- | :--- |
| `OPENVIEW_PORT` | `8088` | Web コンテナの公開 HTTP ポート |
| `OPENVIEW_ACCESS_PASSWORD` | `""` | 簡易アクセスパスワード（空欄で認証無効） |
| `OPENVIEW_DB_PATH` | `/app/data/openview.db` | バックエンド内 SQLite データベースパス |
| `OPENVIEW_ARCHIVE_INTERVAL_SEC` | `300` | バックグラウンドアーカイブ間隔（秒） |
| `OPENVIEW_STREAM_INTERVAL_SEC` | `5` | 相場ブロードキャストのポーリング間隔（秒） |
| `OPENVIEW_BAR_SYNC_INTERVAL_SEC` | `45` | アクティブチャートのバー同期間隔（秒） |
| `OPENVIEW_ALERT_INTERVAL_SEC` | `5` | 24/7 アラート評価周期（秒） |
| `OPENVIEW_ENABLE_YAHOO_WS` | `true` | Yahoo Finance リアルタイム WebSocket 有効化 |
| `OPENVIEW_ENABLE_OKX_WS` | `true` | OKX v5 パブリック WebSocket 有効化 |
| `OPENVIEW_ENABLE_OVERNIGHT_BACKFILL` | `true` | 米国株夜間履歴補完（BOATS + Robinhood）有効化 |
| `OPENVIEW_ENABLE_BACKGROUND_TASKS` | `true` | バックグラウンドタスク全体のマスタースイッチ |
| `OPENVIEW_CORS_ORIGINS` | `*` | 許可 CORS オリジン |
| `SLACK_WEBHOOK_URL` | `""` | Slack Incoming Webhook URL（任意） |
| `DISCORD_WEBHOOK_URL` | `""` | Discord Webhook URL（任意） |
| `FEISHU_WEBHOOK_URL` | `""` | Lark / Feishu カスタム Bot Webhook URL（任意） |
| `FEISHU_WEBHOOK_SECRET` | `""` | Lark / Feishu HMAC-SHA256 署名シークレット（任意） |
| `TELEGRAM_BOT_TOKEN` | `""` | Telegram Bot Token（任意） |
| `TELEGRAM_CHAT_ID` | `""` | Telegram Chat ID（任意） |

---

## テストの実行

```bash
# バックエンド単体・統合テスト (pytest)
cd backend && .venv/bin/pytest -v

# フロントエンド型チェック・単体テスト (vitest)・本番ビルド
cd frontend && npx tsc -b && npm run test -- --run && npm run build
```

---

## クレジット・免責事項 ＆ ライセンス

本リポジトリは [wangw0922/OpenTradeView](https://github.com/wangw0922/OpenTradeView) をベースに作成しています。オリジナルの作者およびコントリビューターの皆様に感謝いたします。

本ソフトウェアで表示される市場データ・ファンダメンタルズ・バックテストおよび模擬売買結果は、研究・学習・個人の相場分析のみを目的としており、投資助言を行うものではありません。

[MIT License](./LICENSE) の下で公開されています。
