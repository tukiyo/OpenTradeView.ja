"""美股 23/5 全天候交易时段与多市场分类器。

支持 2026-12-06 起生效的美股 23/5 规则（基准时区 America/New_York，自动适配 EDT/EST）：
- 周日至周四 21:00 - 24:00 ET: overnight（时间戳归属下一自然日 trade_date）
- 周一至周五 00:00 - 04:00 ET: overnight（归属当日 trade_date）
- 周一至周五 04:00 - 09:30 ET: pre（盘前）
- 周一至周五 09:30 - 16:00 ET: regular（常规盘 RTH）
- 周一至周五 16:00 - 20:00 ET: post（盘后）
- 周一至周四 20:00 - 21:00 ET: maintenance（每日 1 小时清算维护休市）
- 周五 20:00 ET 至 周日 21:00 ET: closed（周末休市）
"""

from datetime import datetime, time, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo

ET_TZ = ZoneInfo("America/New_York")

MarketType = Literal["us_equity", "futures", "forex", "crypto"]
SessionType = Literal["overnight", "pre", "regular", "post", "maintenance", "closed", "24x7", "futures"]

CRYPTO_SUFFIXES = ("-USD", "-USDT", "-USDC", "-BTC", "-ETH", "-EUR")


def detect_market_type(symbol: str) -> MarketType:
    """根据 Yahoo 标的代码后缀识别市场类别。"""
    upper = symbol.strip().upper()
    if upper.endswith("=F"):
        return "futures"
    if upper.endswith("=X"):
        return "forex"
    if any(upper.endswith(suffix) for suffix in CRYPTO_SUFFIXES):
        return "crypto"
    return "us_equity"


def classify_us_equity_session(ts_utc: int) -> tuple[SessionType, str]:
    """将 UTC Unix 秒级时间戳映射为美股 23/5 时段与交易日归属。"""
    dt_et = datetime.fromtimestamp(ts_utc, tz=timezone.utc).astimezone(ET_TZ)
    weekday = dt_et.weekday()  # 0=Mon ... 4=Fri, 5=Sat, 6=Sun
    t = dt_et.time()
    date_str = dt_et.date().isoformat()
    next_date_str = (dt_et.date() + timedelta(days=1)).isoformat()

    # 周六全天休市
    if weekday == 5:
        return "closed", date_str

    # 周日 21:00 前休市，21:00 起开夜盘并归入周一交易日
    if weekday == 6:
        if t >= time(21, 0):
            return "overnight", next_date_str
        return "closed", date_str

    # 周五 20:00 起进入周末休市
    if weekday == 4 and t >= time(20, 0):
        return "closed", date_str

    # 周一至周四 20:00 - 21:00 为每日维护窗口
    if weekday in (0, 1, 2, 3) and time(20, 0) <= t < time(21, 0):
        return "maintenance", date_str

    # 周一至周四 21:00 - 24:00 为次日夜盘
    if weekday in (0, 1, 2, 3) and t >= time(21, 0):
        return "overnight", next_date_str

    # 工作日 00:00 - 04:00 为当日夜盘
    if t < time(4, 0):
        return "overnight", date_str
    if t < time(9, 30):
        return "pre", date_str
    if t < time(16, 0):
        return "regular", date_str
    return "post", date_str


def classify_bar_session(symbol: str, ts_utc: int, interval: str = "5m") -> tuple[SessionType, str]:
    """按标的类型与周期对 K 线时段分类。

    日线及以上周期（1d/1wk/1mo）按交易日整体归属，不按盘中小时拆成盘前盘后。
    """
    market_type = detect_market_type(symbol)
    dt_et = datetime.fromtimestamp(ts_utc, tz=timezone.utc).astimezone(ET_TZ)
    date_str = dt_et.date().isoformat()

    if market_type == "crypto":
        return "24x7", datetime.fromtimestamp(ts_utc, tz=timezone.utc).date().isoformat()

    if market_type in ("futures", "forex"):
        # 期货周六休市，周日 18:00 ET 开盘至周五 17:00 ET
        weekday = dt_et.weekday()
        t = dt_et.time()
        if weekday == 5 or (weekday == 6 and t < time(18, 0)) or (weekday == 4 and t >= time(17, 0)):
            return "closed", date_str
        return "futures", date_str

    if interval in ("1d", "1wk", "1mo"):
        return "regular", date_str

    return classify_us_equity_session(ts_utc)


def get_current_market_status(symbol: str, now_ts: int | None = None) -> dict[str, str]:
    """返回当前时刻的市场状态和中文标签。"""
    ts = now_ts if now_ts is not None else int(datetime.now(timezone.utc).timestamp())
    market_type = detect_market_type(symbol)
    session, trade_date = classify_bar_session(symbol, ts, interval="1m")

    label_map = {
        "overnight": "夜盘",
        "pre": "盘前",
        "regular": "盘中",
        "post": "盘后",
        "maintenance": "每日维护",
        "closed": "休市",
        "24x7": "7×24",
        "futures": "连续交易",
    }
    return {
        "market_type": market_type,
        "session": session,
        "session_label": label_map.get(session, session),
        "trade_date": trade_date,
    }
