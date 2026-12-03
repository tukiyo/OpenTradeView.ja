"""SQLite WAL 数据库初始化与连接管理。"""

import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from app.config import settings

DEFAULT_WATCHLIST = [
    ("AAPL", "Apple Inc.", "美股/ETF"),
    ("NVDA", "NVIDIA Corporation", "美股/ETF"),
    ("TSLA", "Tesla, Inc.", "美股/ETF"),
    ("MSFT", "Microsoft Corporation", "美股/ETF"),
    ("SPY", "SPDR S&P 500 ETF", "美股/ETF"),
    ("QQQ", "Invesco QQQ Trust", "美股/ETF"),
    ("ES=F", "E-Mini S&P 500 期货", "期货/贵金属/外汇"),
    ("NQ=F", "Nasdaq 100 期货", "期货/贵金属/外汇"),
    ("GC=F", "COMEX 黄金期货", "期货/贵金属/外汇"),
    ("SI=F", "COMEX 白银期货", "期货/贵金属/外汇"),
    ("CL=F", "WTI 原油期货", "期货/贵金属/外汇"),
    ("EURUSD=X", "欧元/美元 EUR/USD", "期货/贵金属/外汇"),
    ("BTC-USD", "Bitcoin USD", "加密货币"),
    ("ETH-USD", "Ethereum USD", "加密货币"),
    ("SOL-USD", "Solana USD", "加密货币"),
]

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS bars (
    symbol TEXT NOT NULL,
    interval TEXT NOT NULL,
    ts INTEGER NOT NULL,
    open REAL NOT NULL,
    high REAL NOT NULL,
    low REAL NOT NULL,
    close REAL NOT NULL,
    volume REAL NOT NULL DEFAULT 0,
    session TEXT NOT NULL DEFAULT 'regular',
    trade_date TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (symbol, interval, ts)
);

CREATE TABLE IF NOT EXISTS watchlist (
    symbol TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '自选',
    sort_order INTEGER NOT NULL DEFAULT 0,
    added_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS drawings (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    layout_id TEXT NOT NULL DEFAULT 'default',
    tool_type TEXT NOT NULL,
    points_json TEXT NOT NULL,
    style_json TEXT NOT NULL DEFAULT '{}',
    locked INTEGER NOT NULL DEFAULT 0,
    visible INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drawings_symbol_layout ON drawings(symbol, layout_id);

-- M2-M5 预留表结构
CREATE TABLE IF NOT EXISTS layouts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    config_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS scripts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    engine TEXT NOT NULL,
    code TEXT NOT NULL,
    params_json TEXT NOT NULL DEFAULT '{}',
    source_url TEXT NOT NULL DEFAULT '',
    inputs_json TEXT NOT NULL DEFAULT '{}',
    mounted INTEGER NOT NULL DEFAULT 0,
    mount_order INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS backtest_runs (
    id TEXT PRIMARY KEY,
    script_id TEXT,
    symbol TEXT NOT NULL,
    interval TEXT NOT NULL,
    metrics_json TEXT NOT NULL,
    trades_json TEXT NOT NULL,
    equity_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    interval TEXT NOT NULL,
    condition_json TEXT NOT NULL,
    channels_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    last_triggered_at INTEGER,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_logs (
    id TEXT PRIMARY KEY,
    alert_id TEXT NOT NULL,
    symbol TEXT NOT NULL,
    message TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    triggered_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS indicator_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    indicators_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS paper_accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    initial_cash REAL NOT NULL,
    cash REAL NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS paper_positions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    symbol TEXT NOT NULL,
    side TEXT NOT NULL,
    qty REAL NOT NULL,
    avg_price REAL NOT NULL,
    stop_loss REAL,
    take_profit REAL,
    opened_at INTEGER NOT NULL,
    UNIQUE(account_id, symbol)
);

CREATE TABLE IF NOT EXISTS paper_orders (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    symbol TEXT NOT NULL,
    side TEXT NOT NULL,
    order_type TEXT NOT NULL,
    qty REAL NOT NULL,
    limit_price REAL,
    stop_loss REAL,
    take_profit REAL,
    status TEXT NOT NULL,
    filled_price REAL,
    realized_pnl REAL,
    created_at INTEGER NOT NULL,
    filled_at INTEGER
);

CREATE TABLE IF NOT EXISTS watchlist_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS symbol_notes (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_symbol_notes_symbol ON symbol_notes(symbol, updated_at);

CREATE TABLE IF NOT EXISTS heatmap_presets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'custom',
    symbols_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
"""

DEFAULT_INDICATOR_TEMPLATES = [
    (
        "tpl-ind-trend",
        "趋势均线套 (EMA + BOLL + VOL)",
        '[{"id":"vol-tpl","kind":"VOL","name":"成交量 VOL","pane":"sub","visible":true,"params":{}},{"id":"ema-tpl","kind":"EMA","name":"指数移动平均 EMA","pane":"main","visible":true,"params":{"p1":12,"p2":26,"p3":200}},{"id":"boll-tpl","kind":"BOLL","name":"布林带 BOLL","pane":"main","visible":true,"params":{"period":20,"mult":2}}]',
    ),
    (
        "tpl-ind-momentum",
        "短线动量套 (MA + VWAP + MACD + RSI)",
        '[{"id":"vol-tpl2","kind":"VOL","name":"成交量 VOL","pane":"sub","visible":true,"params":{}},{"id":"ma-tpl2","kind":"MA","name":"移动平均线 MA","pane":"main","visible":true,"params":{"p1":5,"p2":10,"p3":20,"p4":60}},{"id":"vwap-tpl2","kind":"VWAP","name":"成交量加权均价 VWAP","pane":"main","visible":true,"params":{}},{"id":"macd-tpl2","kind":"MACD","name":"MACD","pane":"sub","visible":true,"params":{"fast":12,"slow":26,"signal":9}},{"id":"rsi-tpl2","kind":"RSI","name":"相对强弱指标 RSI","pane":"sub","visible":true,"params":{"period":14}}]',
    ),
]


def _connect(db_path: str | None = None) -> sqlite3.Connection:
    path = Path(db_path or settings.openview_db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def get_db(db_path: str | None = None) -> Iterator[sqlite3.Connection]:
    conn = _connect(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _migrate_schema(conn: sqlite3.Connection) -> None:
    """对历史数据库执行幂等列迁移、冗余索引清理与不对齐零碎 K 线清理。"""
    conn.execute("DROP INDEX IF EXISTS idx_bars_symbol_interval_ts")
    for iv, step in (
        ("1m", 60),
        ("2m", 120),
        ("3m", 180),
        ("5m", 300),
        ("10m", 600),
        ("15m", 900),
        ("30m", 1800),
        ("1h", 1800),
    ):
        conn.execute("DELETE FROM bars WHERE interval = ? AND ts % ? != 0", (iv, step))
    cols = {row["name"] for row in conn.execute("PRAGMA table_info(scripts)").fetchall()}
    migrations = [
        ("source_url", "TEXT NOT NULL DEFAULT ''"),
        ("inputs_json", "TEXT NOT NULL DEFAULT '{}'"),
        ("mounted", "INTEGER NOT NULL DEFAULT 0"),
        ("mount_order", "INTEGER NOT NULL DEFAULT 0"),
    ]
    for col_name, col_def in migrations:
        if col_name not in cols:
            conn.execute(f"ALTER TABLE scripts ADD COLUMN {col_name} {col_def}")

    wl_cols = {row["name"] for row in conn.execute("PRAGMA table_info(watchlist)").fetchall()}
    wl_migrations = [
        ("group_id", "TEXT NOT NULL DEFAULT 'default'"),
        ("flag_color", "TEXT"),
    ]
    for col_name, col_def in wl_migrations:
        if col_name not in wl_cols:
            conn.execute(f"ALTER TABLE watchlist ADD COLUMN {col_name} {col_def}")


def init_db(db_path: str | None = None) -> None:
    """初始化表结构并写入默认自选列表（仅在 watchlist 为空时）。"""
    with get_db(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        _migrate_schema(conn)
        count_row = conn.execute("SELECT COUNT(*) AS cnt FROM watchlist").fetchone()
        if count_row and count_row["cnt"] == 0:
            now_ts = int(time.time())
            conn.executemany(
                "INSERT OR IGNORE INTO watchlist (symbol, name, category, sort_order, added_at) VALUES (?, ?, ?, ?, ?)",
                [
                    (sym, name, cat, idx, now_ts)
                    for idx, (sym, name, cat) in enumerate(DEFAULT_WATCHLIST)
                ],
            )
        now_ts = int(time.time())
        conn.execute(
            """
            INSERT OR IGNORE INTO watchlist_groups (id, name, sort_order, created_at)
            VALUES ('default', '默认自选', 0, ?)
            """,
            (now_ts,),
        )
        conn.execute(
            """
            INSERT OR IGNORE INTO paper_accounts (id, name, initial_cash, cash, updated_at)
            VALUES ('default', '默认模拟账户', 100000.0, 100000.0, ?)
            """,
            (now_ts,),
        )
        tpl_row = conn.execute("SELECT COUNT(*) AS cnt FROM indicator_templates").fetchone()
        if tpl_row and tpl_row["cnt"] == 0:
            conn.executemany(
                "INSERT OR IGNORE INTO indicator_templates (id, name, indicators_json, updated_at) VALUES (?, ?, ?, ?)",
                [(tid, name, cfg, now_ts) for tid, name, cfg in DEFAULT_INDICATOR_TEMPLATES],
            )
