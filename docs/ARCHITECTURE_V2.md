# OpenTradeView v2 技術アーキテクチャ設計ブループリント

## 1. 現状分析とシステム上限

パフォーマンス最適化・セキュリティ強化・リファクタリングを経て、OpenTradeView v1 では単一ノード上の主要ボトルネック（SQLite 接続プール・部分インデックス、O(1) 増分指標更新、Pine Web Worker 隔離、Zustand 細粒度購読）を解消しました。さらなるスケーラビリティ・複数データソース冗長化・サンドボックス堅牢性の観点から、将来的な拡張ポイントは以下の 4 点です。

1. **ストレージ結合**: 設定・取引台帳（ウォッチリスト・描画・模擬売買注文・アラート）と高頻度 OHLCV 時系列データが同一の SQLite ファイルに同居しており、大量履歴書き込み時の WAL 膨張や横断スキャン性能に上限があります。
2. **データソースの単一依存**: `yfinance` および Yahoo Protobuf WebSocket への依存度が高く、複数プロバイダ（Polygon / Alpaca / Binance / ローカル Parquet 等）の標準化アダプタやサーキットブレーカー、決定的リプレイ録画機構が求められます。
3. **Python 戦略サンドボックスの OS/Wasm 隔離**: 現行の「AST ホワイトリスト + 制限プロキシ + `spawn` ワーカー + 15秒強制終了」は一般的な RCE や無限ループを防御しますが、OS レベル（`nsjail` + `seccomp-bpf` + `cgroups`）または Wasm（Pyodide）境界によるさらなる強化の余地があります。
4. **フロントエンド高頻度ストリーム分離**: `IncrementalIndicatorSession` による O(1) 更新は実装済みですが、高頻度マルチペイン更新時のさらなる最適化としてゼロアロケーション EventBus への分離が可能です。

---

## 2. v2 ターゲットアーキテクチャ階層設計

```mermaid
flowchart TD
    UI["Frontend UI Shell (React + Zustand Low-Freq UI Store)"]
    BUS["Frontend High-Freq TickBus (Zero-Alloc RingBuffer -> Canvas / LWC)"]
    WORKER["Frontend Compute Workers (PineTS Wasm/Worker + Canvas Offscreen)"]
    GW["API & WebSocket Gateway (FastAPI + RateLimiter + Backpressure)"]
    MDB["Unified MarketDataBus (Adapter Registry + CircuitBreaker + Replay Recorder)"]
    CAL["MarketCalendar & CorporateAction Engine (TSE/US TradingHours / Splits / Dividends)"]
    ENG["Domain Engines: AlertEngine (Event-Driven) | PaperLedger (Append-Only) | Backtester"]
    SBX["Isolated Strategy Sandbox (Pyodide/Wasm or nsjail + seccomp-bpf + cgroups)"]
    OLTP["OLTP Store (SQLite/WAL or Postgres: Accounts, Orders, Drawings, Alerts)"]
    TSDB["Time-Series Tier (DuckDB + Partitioned Parquet: Hot/Warm/Cold OHLCV)"]

    UI <-->|"HTTP / Low-Freq Control"| GW
    GW -->|"Binary/Delta WS Stream"| BUS
    BUS --> WORKER
    GW --> MDB
    GW --> ENG
    MDB --> CAL
    MDB --> TSDB
    ENG --> CAL
    ENG --> SBX
    ENG --> OLTP
    SBX -->|"Immutable Arrow/SharedArray"| TSDB
```

---

## 3. オブザーバビリティと SLO 指標

| 領域 | 主要メトリクス（OpenTelemetry / Prometheus） | 目標 SLO |
| :--- | :--- | :--- |
| 相場配信ホットパス | `ws_fanout_encode_ms`, `ws_queue_depth`, `tick_to_render_p99_ms` | P99 サーバー配信遅延 `< 15 ms` |
| アラートエンジン | `alert_eval_cycle_ms`, `alert_trigger_to_webhook_ms`, `stale_bar_ratio` | 評価ループ `< 200 ms`、発火〜Webhook 通知 `< 1.5 s` |
| バックテスト基盤 | `backtest_queue_wait_ms`, `backtest_exec_p95_ms`, `sandbox_kill_total` | 10年日足バックテスト P95 `< 800 ms` |
| ストレージ層 | `sqlite_write_lock_wait_ms`, `duckdb_scan_rows_per_sec`, `cache_hit_ratio` | ローカルキャッシュヒット率 `>= 98%` |

---

## 4. 段階的移行ロードマップ

| フェーズ | 主要成果物 | 移行・リスク管理方針 |
| :--- | :--- | :--- |
| **Phase 1（完了）**: 単機最適化・日本環境対応 | SQLite 接続プール・AST/Worker 隔離・O(1) 増分指標・東証/JST 対応・Slack/Discord Webhook 対応 | 既存 REST/WS プロトコルおよび SQLite スキーマとの後方互換性を維持 |
| **Phase 2（2–3 週）**: データバス＆ストレージ分離 | `MarketDataBus` マルチソースアダプタ・DuckDB/Parquet 時系列層・統合 `MarketCalendar`（東証/米国祝祭日） | SQLite と Parquet のデュアルライト検証およびロールバック切替 |
| **Phase 3（4–6 週）**: Wasm/nsjail 隔離＆TickBus | Python/Pine 実行基盤の Wasm/nsjail 化・高頻度 Tick の React 状態ツリー分離 | フィーチャーフラグによる段階的切替 |
