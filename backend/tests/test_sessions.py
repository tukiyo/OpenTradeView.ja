"""米国株 23/5 セッション・東証 (JST) セッションおよび市場分類の単体テスト。"""

from datetime import datetime
from zoneinfo import ZoneInfo

from app.sessions import classify_bar_session, classify_jp_equity_session, classify_us_equity_session, detect_market_type, get_current_market_status

ET = ZoneInfo("America/New_York")
JST = ZoneInfo("Asia/Tokyo")


def _ts_et(year: int, month: int, day: int, hour: int, minute: int = 0) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=ET).timestamp())


def _ts_jst(year: int, month: int, day: int, hour: int, minute: int = 0) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=JST).timestamp())


def test_detect_market_type():
    assert detect_market_type("AAPL") == "us_equity"
    assert detect_market_type("7203.T") == "jp_equity"
    assert detect_market_type("^N225") == "jp_equity"
    assert detect_market_type("ES=F") == "futures"
    assert detect_market_type("GC=F") == "futures"
    assert detect_market_type("EURUSD=X") == "forex"
    assert detect_market_type("USDJPY=X") == "forex"
    assert detect_market_type("BTC-USD") == "crypto"


def test_us_equity_23_5_overnight_and_trade_date_winter_est():
    # 2026-12-06 是周日（冬令时 EST），21:00 ET 开夜盘，trade_date 应归属周一 2026-12-07
    assert classify_us_equity_session(_ts_et(2026, 12, 6, 20, 59)) == ("closed", "2026-12-06")
    assert classify_us_equity_session(_ts_et(2026, 12, 6, 21, 0)) == ("overnight", "2026-12-07")
    assert classify_us_equity_session(_ts_et(2026, 12, 6, 23, 30)) == ("overnight", "2026-12-07")

    # 周一 00:00-04:00 ET 仍为夜盘且归属周一 2026-12-07
    assert classify_us_equity_session(_ts_et(2026, 12, 7, 1, 15)) == ("overnight", "2026-12-07")
    assert classify_us_equity_session(_ts_et(2026, 12, 7, 4, 0)) == ("pre", "2026-12-07")
    assert classify_us_equity_session(_ts_et(2026, 12, 7, 9, 30)) == ("regular", "2026-12-07")
    assert classify_us_equity_session(_ts_et(2026, 12, 7, 16, 0)) == ("post", "2026-12-07")
    # 周一 20:00-21:00 ET 为每日维护窗口
    assert classify_us_equity_session(_ts_et(2026, 12, 7, 20, 0)) == ("maintenance", "2026-12-07")
    assert classify_us_equity_session(_ts_et(2026, 12, 7, 20, 59)) == ("maintenance", "2026-12-07")
    # 周一 21:00 ET 开周二夜盘
    assert classify_us_equity_session(_ts_et(2026, 12, 7, 21, 0)) == ("overnight", "2026-12-08")


def test_us_equity_weekend_close_and_summer_edt():
    # 周五 20:00 ET 起进入周末休市（2026-12-11 为周五）
    assert classify_us_equity_session(_ts_et(2026, 12, 11, 19, 55)) == ("post", "2026-12-11")
    assert classify_us_equity_session(_ts_et(2026, 12, 11, 20, 0)) == ("closed", "2026-12-11")
    assert classify_us_equity_session(_ts_et(2026, 12, 12, 12, 0)) == ("closed", "2026-12-12")

    # 夏令时 EDT（2026-07-08 周三）校验 ZoneInfo 自动切换
    assert classify_us_equity_session(_ts_et(2026, 7, 8, 9, 30)) == ("regular", "2026-07-08")
    assert classify_us_equity_session(_ts_et(2026, 7, 8, 21, 5)) == ("overnight", "2026-07-09")


def test_non_equity_sessions():
    ts = _ts_et(2026, 12, 6, 12, 0)
    assert classify_bar_session("BTC-USD", ts, "5m")[0] == "24x7"
    # 日曜 12:00 ET は先物休場、18:00 ET 以降は取引開始
    assert classify_bar_session("GC=F", _ts_et(2026, 12, 6, 12, 0), "5m")[0] == "closed"
    assert classify_bar_session("GC=F", _ts_et(2026, 12, 6, 18, 30), "5m")[0] == "futures"


def test_jp_equity_tse_sessions_jst():
    # 2026-12-07 は月曜日 (JST)
    assert classify_jp_equity_session(_ts_jst(2026, 12, 7, 8, 59)) == ("closed", "2026-12-07")
    assert classify_jp_equity_session(_ts_jst(2026, 12, 7, 9, 0)) == ("regular", "2026-12-07")
    assert classify_jp_equity_session(_ts_jst(2026, 12, 7, 11, 29)) == ("regular", "2026-12-07")
    assert classify_jp_equity_session(_ts_jst(2026, 12, 7, 11, 30)) == ("maintenance", "2026-12-07")
    assert classify_jp_equity_session(_ts_jst(2026, 12, 7, 12, 30)) == ("regular", "2026-12-07")
    assert classify_jp_equity_session(_ts_jst(2026, 12, 7, 15, 29)) == ("regular", "2026-12-07")
    assert classify_jp_equity_session(_ts_jst(2026, 12, 7, 15, 30)) == ("closed", "2026-12-07")
    # 土曜日は休場
    assert classify_jp_equity_session(_ts_jst(2026, 12, 5, 10, 0)) == ("closed", "2026-12-05")
    st_lunch = get_current_market_status("7203.T", _ts_jst(2026, 12, 7, 12, 0))
    assert st_lunch["market_type"] == "jp_equity"
    assert st_lunch["session_label"] == "昼休み"
    st_open = get_current_market_status("^N225", _ts_jst(2026, 12, 7, 10, 0))
    assert st_open["session_label"] == "立会中"
