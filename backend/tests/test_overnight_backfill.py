"""美股 24/5 夜盘历史回补与入库回归测试（全 Mock 零外网依赖）。"""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from app.db import get_db, init_db
from app.models import BarModel
from app.providers.base import MarketDataProvider
from app.providers.overnight import (
    _RAW_CACHE,
    aggregate_overnight_bars,
    fetch_watchlist_overnight_entries,
    merge_bars_with_overnight,
    parse_robinhood_overnight_bars,
    to_robinhood_symbol,
)
from app.services.bar_store import BarStoreService

ET = ZoneInfo("America/New_York")


class _NoopProvider(MarketDataProvider):
    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None):
        return []

    async def fetch_quote(self, symbol: str):
        raise NotImplementedError

    async def search_symbols(self, query: str):
        return []

    async def fetch_summary(self, symbol: str):
        return {}


def test_to_robinhood_symbol():
    assert to_robinhood_symbol("brk-b") == "BRK.B"
    assert to_robinhood_symbol(" SOXL ") == "SOXL"


def test_parse_robinhood_overnight_bars_filters_and_sets_trade_date():
    # 2026-12-03 20:05 ET = 2026-12-04T01:05:00Z -> trade_date 归属 2026-12-04
    raw = [
        {
            "begins_at": "2026-12-04T00:55:00Z",
            "open_price": "48.10",
            "high_price": "48.20",
            "low_price": "48.00",
            "close_price": "48.15",
            "volume": 1000,
            "session": "post",
            "interpolated": False,
        },
        {
            "begins_at": "2026-12-04T01:00:00Z",
            "open_price": "48.20",
            "high_price": "48.20",
            "low_price": "48.20",
            "close_price": "48.20",
            "volume": 0,
            "session": "overnight",
            "interpolated": True,
        },
        {
            "begins_at": "2026-12-04T01:05:00Z",
            "open_price": "48.50",
            "high_price": "49.10",
            "low_price": "48.40",
            "close_price": "49.00",
            "volume": 12345,
            "session": "overnight",
            "interpolated": False,
        },
        {
            "begins_at": "2026-12-04T05:30:00Z",  # 00:30 ET -> 归属 2026-12-04
            "open_price": "44.00",
            "high_price": "44.20",
            "low_price": "43.90",
            "close_price": "44.10",
            "volume": 2000,
            "session": "overnight",
            "interpolated": False,
        },
    ]
    bars = parse_robinhood_overnight_bars(raw)
    assert len(bars) == 2
    assert all(b.session == "overnight" for b in bars)
    assert bars[0].trade_date == "2026-12-04"
    assert bars[1].trade_date == "2026-12-04"
    assert bars[0].volume == 12345.0


def test_aggregate_15s_to_1m_and_merge_priority():
    t0 = int(datetime(2026, 12, 3, 21, 5, 0, tzinfo=ET).timestamp())
    bars_15s = [
        BarModel(ts=t0, open=43.0, high=43.2, low=42.9, close=43.1, volume=100, session="overnight", trade_date="2026-12-04"),
        BarModel(ts=t0 + 15, open=43.1, high=43.5, low=43.0, close=43.4, volume=200, session="overnight", trade_date="2026-12-04"),
        BarModel(ts=t0 + 30, open=43.4, high=43.4, low=42.8, close=42.95, volume=150, session="overnight", trade_date="2026-12-04"),
        BarModel(ts=t0 + 45, open=42.95, high=43.3, low=42.9, close=43.25, volume=250, session="overnight", trade_date="2026-12-04"),
    ]
    bars_1m = aggregate_overnight_bars(bars_15s, 60)
    assert len(bars_1m) == 1
    b = bars_1m[0]
    assert b.ts == t0 and b.ts % 60 == 0
    assert b.open == 43.0
    assert b.high == 43.5
    assert b.low == 42.8
    assert b.close == 43.25
    assert b.volume == 700.0
    assert b.session == "overnight"

    primary = [BarModel(ts=t0, open=43.01, high=43.6, low=42.7, close=43.28, volume=999, session="regular", trade_date="2026-12-04")]
    extra = BarModel(ts=t0 + 60, open=43.25, high=43.4, low=43.1, close=43.3, volume=300, session="overnight", trade_date="2026-12-04")
    merged = merge_bars_with_overnight(primary, [b, extra])
    assert [m.ts for m in merged] == [t0, t0 + 60]
    assert merged[0].close == 43.28 and merged[0].session == "regular"
    assert merged[1].session == "overnight"


def test_save_overnight_bars_batch_preserves_open_close_and_meta(tmp_path):
    db_path = str(tmp_path / "overnight.db")
    init_db(db_path)
    store = BarStoreService(provider=_NoopProvider(), db_path=db_path)

    ts1 = int(datetime(2026, 12, 3, 22, 35, 0, tzinfo=ET).timestamp())
    ts0 = ts1 - 60
    # 模拟实时录制先落库的 ts1（无成交量）
    live_bar = BarModel(ts=ts1, open=42.9, high=43.0, low=42.8, close=42.95, volume=0.0, session="overnight", trade_date="2026-12-04")
    store.save_live_bars_batch([("SOXL", "1m", live_bar)])

    # 设置初始 bar_sync_meta 时间戳，确认夜盘回补不覆盖 last_updated
    with get_db(db_path, write=True) as conn:
        conn.execute("INSERT INTO bar_sync_meta (symbol, interval, last_updated, backfilled) VALUES ('SOXL', '1m', 123456, 0)")

    backfill_bars = [
        ("SOXL", "1m", BarModel(ts=ts0, open=43.2, high=43.4, low=43.1, close=43.3, volume=5000.0, session="overnight", trade_date="2026-12-04")),
        ("SOXL", "1m", BarModel(ts=ts1, open=99.0, high=43.2, low=42.7, close=99.0, volume=8888.0, session="overnight", trade_date="2026-12-04")),
    ]
    saved = store.save_overnight_bars_batch(backfill_bars)
    assert saved == 2

    rows, last_upd = store.read_cached_bars("SOXL", "1m", "eth", limit=10)
    assert last_upd == 123456
    assert len(rows) == 2
    assert rows[0].ts == ts0 and rows[0].volume == 5000.0
    # ts1 保留原有的 live open=42.9, close=42.95，并合并极值与补齐 volume=8888
    assert rows[1].open == 42.9
    assert rows[1].close == 42.95
    assert rows[1].high == 43.2
    assert rows[1].low == 42.7
    assert rows[1].volume == 8888.0


@pytest.mark.asyncio
async def test_fetch_watchlist_overnight_entries_maps_brk_and_filters_non_us(monkeypatch):
    _RAW_CACHE.clear()

    class _FakeResp:
        status_code = 200

        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

    class _FakeClient:
        async def get(self, url, params=None, headers=None, timeout=12.0):
            syms = str((params or {}).get("symbols", "")).split(",")
            iv = (params or {}).get("interval")
            # 确保 ES=F / BTC-USD 不会发给 Robinhood，且 BRK-B 已映射为 BRK.B
            assert "ES=F" not in syms
            assert "BTC-USD" not in syms
            assert "BRK.B" in syms
            t_str = "2026-12-04T02:00:00Z" if iv != "15second" else "2026-12-04T02:00:00Z"
            results = [
                {
                    "symbol": s,
                    "historicals": [
                        {
                            "begins_at": t_str,
                            "open_price": "10.0",
                            "high_price": "11.0",
                            "low_price": "9.5",
                            "close_price": "10.5",
                            "volume": 120,
                            "session": "overnight",
                            "interpolated": False,
                        }
                    ],
                }
                for s in syms
            ]
            return _FakeResp({"results": results})

    monkeypatch.setattr("app.providers.overnight.get_http_client", lambda: _FakeClient())

    entries = await fetch_watchlist_overnight_entries(["SOXL", "BRK-B", "ES=F", "BTC-USD"], full_history=True)
    by_pair = {(sym, iv): bar for sym, iv, bar in entries}
    expected_intervals = {"1m", "2m", "3m", "5m", "10m", "15m", "30m", "1h"}
    for sym in ("SOXL", "BRK-B"):
        for iv in expected_intervals:
            assert (sym, iv) in by_pair
            assert by_pair[(sym, iv)].session == "overnight"
    assert all(sym in ("SOXL", "BRK-B") for sym, _, _ in entries)
