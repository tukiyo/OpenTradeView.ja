"""米国株 23/5 セッション・東証 (JST) セッションおよびマルチマーケット分類器。"""

from datetime import datetime, time, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo

ET_TZ = ZoneInfo("America/New_York")
JST_TZ = ZoneInfo("Asia/Tokyo")

MarketType = Literal["us_equity", "jp_equity", "futures", "forex", "crypto"]
SessionType = Literal["overnight", "pre", "regular", "post", "maintenance", "closed", "24x7", "futures"]

CRYPTO_SWAP_SUFFIXES = ("-USDT-SWAP", "-USD-SWAP", "-USDC-SWAP")
CRYPTO_SUFFIXES = ("-USD", "-USDT", "-USDC", "-BTC", "-ETH", "-EUR", *CRYPTO_SWAP_SUFFIXES)
JP_INDEX_SYMBOLS = ("^N225", "^TOPX", "^TPX")
NON_US_EXCHANGE_SUFFIXES = (
    ".HK", ".SS", ".SZ", ".BJ", ".TW", ".TWO", ".KS", ".KQ", ".T",
    ".L", ".DE", ".F", ".PA", ".AS", ".BR", ".SW", ".MI", ".MC",
    ".TO", ".V", ".AX", ".NZ", ".SI", ".NS", ".BO", ".SA", ".MX",
)


def detect_market_type(symbol: str) -> MarketType:
    """Yahoo Finance シンボル接尾辞から市場カテゴリを判定する。"""
    upper = symbol.strip().upper()
    if upper.endswith("=F"):
        return "futures"
    if upper.endswith("=X"):
        return "forex"
    if any(upper.endswith(suffix) for suffix in CRYPTO_SUFFIXES):
        return "crypto"
    if upper.endswith(".T") or upper in JP_INDEX_SYMBOLS:
        return "jp_equity"
    return "us_equity"


def is_jp_equity_symbol(symbol: str) -> bool:
    return detect_market_type(symbol) == "jp_equity"


def is_us_equity_symbol(symbol: str) -> bool:
    upper = symbol.strip().upper()
    if upper.startswith("^") or upper.endswith(NON_US_EXCHANGE_SUFFIXES):
        return False
    return detect_market_type(upper) == "us_equity"


def is_crypto_symbol(symbol: str) -> bool:
    return detect_market_type(symbol) == "crypto"


def is_crypto_swap_symbol(symbol: str) -> bool:
    return symbol.strip().upper().endswith(CRYPTO_SWAP_SUFFIXES)


def to_okx_inst_id(symbol: str) -> str:
    """OpenTradeView 暗号資産シンボルを OKX instId へ正規化する（BTC-USD -> BTC-USDT、SWAP はそのまま維持）。"""
    upper = symbol.strip().upper()
    if upper.endswith(CRYPTO_SWAP_SUFFIXES) or upper.endswith(("-USDT", "-USDC", "-BTC", "-ETH", "-EUR")):
        return upper
    if upper.endswith("-USD"):
        return f"{upper[:-4]}-USDT"
    return upper


def classify_jp_equity_session(ts_utc: int) -> tuple[SessionType, str]:
    """UTC Unix 秒タイムスタンプを東証 (Asia/Tokyo) の立会時間と営業日へ分類する。
    東証立会時間（2024年11月以降）：前場 09:00-11:30 JST、昼休み 11:30-12:30 JST、後場 12:30-15:30 JST。
    """
    dt_jst = datetime.fromtimestamp(ts_utc, tz=timezone.utc).astimezone(JST_TZ)
    weekday = dt_jst.weekday()
    t = dt_jst.time()
    date_str = dt_jst.date().isoformat()
    if weekday >= 5:
        return "closed", date_str
    if time(9, 0) <= t < time(11, 30) or time(12, 30) <= t < time(15, 30):
        return "regular", date_str
    if time(11, 30) <= t < time(12, 30):
        return "maintenance", date_str
    return "closed", date_str


def classify_us_equity_session(ts_utc: int) -> tuple[SessionType, str]:
    """UTC Unix 秒タイムスタンプを米国株 23/5 セッションと取引日へマッピングする。"""
    dt_et = datetime.fromtimestamp(ts_utc, tz=timezone.utc).astimezone(ET_TZ)
    weekday = dt_et.weekday()
    t = dt_et.time()
    date_str = dt_et.date().isoformat()
    next_date_str = (dt_et.date() + timedelta(days=1)).isoformat()

    if weekday == 5:
        return "closed", date_str
    if weekday == 6:
        return ("overnight", next_date_str) if t >= time(21, 0) else ("closed", date_str)
    if weekday == 4 and t >= time(20, 0):
        return "closed", date_str
    if weekday in (0, 1, 2, 3) and time(20, 0) <= t < time(21, 0):
        return "maintenance", date_str
    if weekday in (0, 1, 2, 3) and t >= time(21, 0):
        return "overnight", next_date_str
    if t < time(4, 0):
        return "overnight", date_str
    if t < time(9, 30):
        return "pre", date_str
    if t < time(16, 0):
        return "regular", date_str
    return "post", date_str


def classify_bar_session(symbol: str, ts_utc: int, interval: str = "5m") -> tuple[SessionType, str]:
    """銘柄種別と時間足に応じてバーのセッションを分類する。日足以上は UTC ベースで日付ずれを防ぐ。"""
    market_type = detect_market_type(symbol)
    dt_utc = datetime.fromtimestamp(ts_utc, tz=timezone.utc)
    if market_type == "crypto":
        return "24x7", dt_utc.date().isoformat()

    if market_type == "jp_equity":
        dt_jst = dt_utc.astimezone(JST_TZ)
        if interval in ("1d", "1wk", "1mo"):
            return "regular", dt_jst.date().isoformat()
        return classify_jp_equity_session(ts_utc)

    dt_et = dt_utc.astimezone(ET_TZ)
    et_date = dt_et.date().isoformat()

    if market_type in ("futures", "forex"):
        weekday = dt_et.weekday()
        t = dt_et.time()
        # 土曜終日休場 / 日曜 18:00 ET 前休場 / 金曜 17:00 ET 以降休場 / 月-木 17:00-18:00 ET 日次メンテナンス
        if (
            weekday == 5
            or (weekday == 6 and t < time(18, 0))
            or (weekday == 4 and t >= time(17, 0))
            or (market_type == "futures" and weekday in (0, 1, 2, 3) and time(17, 0) <= t < time(18, 0))
        ):
            return "closed", et_date
        return "futures", et_date

    if interval in ("1d", "1wk", "1mo"):
        # 日足タイムスタンプは 00:00 UTC 付近のため、ET 変換による前日ずれを回避
        utc_date = dt_utc.date().isoformat() if dt_utc.hour < 4 else et_date
        return "regular", utc_date

    if not is_us_equity_symbol(symbol):
        return "regular", et_date

    return classify_us_equity_session(ts_utc)


def get_current_market_status(symbol: str, now_ts: int | None = None) -> dict[str, str]:
    """現在時刻の市場ステータスと日本語ラベルを返す。"""
    ts = now_ts if now_ts is not None else int(datetime.now(timezone.utc).timestamp())
    market_type = detect_market_type(symbol)
    session, trade_date = classify_bar_session(symbol, ts, interval="1m")
    label_map = {
        "overnight": "夜間取引",
        "pre": "プレ市場",
        "regular": "立会中",
        "post": "時間外",
        "maintenance": "昼休み" if market_type == "jp_equity" else "メンテナンス",
        "closed": "休場",
        "24x7": "24時間取引",
        "futures": "連続取引",
    }
    return {
        "market_type": market_type,
        "session": session,
        "session_label": label_map.get(session, session),
        "trade_date": trade_date,
    }
