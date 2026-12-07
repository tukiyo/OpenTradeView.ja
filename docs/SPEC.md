# OpenTradeView（日本語版）— 機能仕様書 & API 仕様

## 1. プロジェクト概要と目的

**OpenTradeView** は、個人向けマルチマーケットチャート分析・クオンツ検証用のセルフホスト型 TradingView 代替システムです。**Yahoo Finance / OKX** の無料市場データおよびファンダメンタルズデータに対応し、Docker Compose（デフォルトポート `8088`）でローカルまたは自宅サーバー上で 24 時間稼働させることができます。

### 1.1 対応市場と取引ルール
- **日本株・指数（東証 TSE / JPX）**
  - タイムゾーン基準：`Asia/Tokyo`（JST / UTC+9）
  - **前場**：平日 `09:00 – 11:30 JST`（`regular` / 立会中）
  - **昼休み**：平日 `11:30 – 12:30 JST`（`maintenance` / 昼休み）
  - **後場**：平日 `12:30 – 15:30 JST`（`regular` / 立会中）
  - **休場**：土日および立会時間外（`closed` / 休場）
  - 対象例：`^N225`, `7203.T`, `6758.T`, `8035.T`, `9984.T`, `8306.T`, `1306.T`
- **米国株・ETF（23×5 セッションモデル）**
  - タイムゾーン基準：`America/New_York`（EDT/EST 夏冬時間自動対応）
  - **夜間取引（Overnight）**：日〜木 `21:00 – 24:00 ET`（翌営業日帰属）および月〜金 `00:00 – 04:00 ET`
  - **プレ市場（Pre-Market）**：月〜金 `04:00 – 09:30 ET`
  - **立会中（Regular / RTH）**：月〜金 `09:30 – 16:00 ET`
  - **時間外（Post-Market）**：月〜金 `16:00 – 20:00 ET`
  - **日次メンテナンス**：月〜木 `20:00 – 21:00 ET`
- **先物・コモディティ・FX**：`ES=F`, `NQ=F`, `GC=F`, `SI=F`, `CL=F`, `USDJPY=X`, `EURUSD=X`
- **暗号資産（OKX 現物・無期限先物）**：`BTC-USD` / `BTC-USDT` / `BTC-USDT-SWAP` 等（`24x7` 連続取引）

---

## 2. システムアーキテクチャ

- **フロントエンド**：React 19 + TypeScript + Tailwind CSS v4 + Zustand + `lightweight-charts` v5 + `LuxAlgo/PineTS`（ES Web Worker）
- **バックエンド**：FastAPI + Python 3.12 + Uvicorn + SQLite WAL 接続プール + `yfinance` / OKX v5 REST & WS + `Backtesting.py`（隔離ワーカー）
- **リバースプロキシ**：Nginx（`:8088` 統合エントリポイント）

---

## 3. REST & WebSocket API 一覧

### 3.1 認証・ヘルスチェック
- `GET /api/health` — サービス・DB ヘルスチェック
- `GET /api/auth/status` — `{"auth_required": bool, "authenticated": bool}`
- `POST /api/auth/login` — `OPENVIEW_ACCESS_PASSWORD` 設定時のログイン認証

### 3.2 市場データ・キャッシュ
- `GET /api/search?q=...` — 銘柄検索（Yahoo Finance + 日米主要銘柄フォールバック）
- `GET /api/bars?symbol=...&interval=5m&session_mode=eth&limit=1200&refresh=false` — ローソク足取得（`2m/3m/10m/2h/4h/6h/12h` サーバー側リサンプリング・履歴ページネーション対応）
- `GET /api/quote?symbol=...` — リアルタイム気配値・セッション状態
- `GET /api/summary/{symbol}` — 銘柄概要（52週高安・時価総額・PER・OKX 資金調達率等）
- `GET /api/events/{symbol}` — 企業イベント（E: 決算 / D: 配当 / S: 株式分割）
- `GET /api/fundamentals/{symbol}?period_type=annual|quarterly` — 財務三表・アナリスト評価・ニュース
- `GET /api/cache/status` — SQLite キャッシュ統計

### 3.3 ウォッチリスト・描画・レイアウト・テンプレート・メモ
- `GET/POST /api/watchlist` | `PATCH/DELETE /api/watchlist/{symbol}` | `PUT /api/watchlist/reorder`
- `GET/POST /api/watchlist/groups` | `PUT/DELETE /api/watchlist/groups/{id}`
- `GET/POST/DELETE /api/drawings` | `PUT/DELETE /api/drawings/{id}`
- `GET /api/layouts` | `GET/PUT/DELETE /api/layouts/{id}`
- `GET/POST /api/indicator-templates` | `DELETE /api/indicator-templates/{id}`
- `GET/POST /api/notes` | `PUT/DELETE /api/notes/{id}`

### 3.4 スクリプト・バックテスト・ペーパートレード
- `GET/POST /api/scripts` | `PUT/DELETE /api/scripts/{id}` | `POST /api/scripts/import-url`
- `POST /api/backtest/run` | `GET /api/backtest/runs` | `DELETE /api/backtest/runs/{id}`
- `GET /api/paper/account` | `POST /api/paper/reset` | `POST/DELETE /api/paper/orders` | `POST /api/paper/positions/{symbol}/close` | `PATCH /api/paper/positions/{symbol}` | `POST /api/paper/evaluate`

### 3.5 マーケットハブ（ヒートマップ・スクリーナー・カレンダー・ニュース）
- `GET /api/market/screener?pool=jp_core|sp_core|watchlist|all&sort=change_percent&order=desc`
- `GET /api/market/heatmap?preset=jp_core|sp_core|nasdaq_core|watchlist|<custom_id>`
- `GET/POST /api/heatmaps` | `PUT/DELETE /api/heatmaps/{id}`
- `GET /api/market/calendar?scope=watchlist|core`
- `GET /api/market/news?scope=watchlist|symbol&symbol=...`

### 3.6 24/7 アラート・Webhook 通知・OKX クオンツコンソール
- `GET/POST /api/alerts` | `PUT/DELETE /api/alerts/{id}` | `POST /api/alerts/{id}/evaluate` | `GET /api/alerts/logs`
- Webhook テスト送信：`POST /api/alerts/test-slack` | `POST /api/alerts/test-discord` | `POST /api/alerts/test-feishu`
- クオンツコンソール：`GET /api/quant/dashboard` | `PATCH /api/quant/config` | `POST /api/quant/config/test-slack` | `POST /api/quant/config/test-discord` | `POST /api/quant/config/test-feishu` | `POST /api/quant/config/test-telegram` | `/api/quant/credentials` | `/api/quant/bots` | `/api/quant/backtest` | `/api/quant/emergency-stop`

### 3.7 WebSocket リアルタイム配信
- `WS /ws/quotes`
  - クライアント送信：`{"action": "subscribe", "symbols": ["^N225", "7203.T", "AAPL", "BTC-USD"], "interval": "5m"}`
  - サーバー配信：`quote` / `bar` / `alert` / `quant_update` / `status`
