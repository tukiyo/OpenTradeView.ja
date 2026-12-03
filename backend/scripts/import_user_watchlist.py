"""幂等导入用户 6 个自选分组与全部 106 个关注标的（含 Yahoo 代码映射）。"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parents[1]
if str(APP_ROOT) not in sys.path:
    sys.path.insert(0, str(APP_ROOT))

from app.config import settings
from app.db import get_db, init_db

USER_WATCHLIST_GROUPS: list[tuple[str, str, int, list[tuple[str, str]]]] = [
    (
        "grp-01-long-etf",
        "01 做多｜ETF与商品",
        1,
        [
            ("QQQ", "纳斯达克100 ETF (Invesco QQQ)"),
            ("QQQM", "纳斯达克100迷你 ETF (Invesco QQQM)"),
            ("VTI", "全美股市 ETF (Vanguard Total Stock)"),
            ("VOO", "标普500 ETF (Vanguard S&P 500)"),
            ("VUG", "大盘成长 ETF (Vanguard Growth)"),
            ("SCHG", "嘉信大盘成长 ETF (Schwab Large-Cap Growth)"),
            ("VOOG", "标普500成长 ETF (Vanguard S&P 500 Growth)"),
            ("VT", "全球股市 ETF (Vanguard Total World)"),
            ("SPGM", "全球股票 ACWI ETF (SPDR MSCI)"),
            ("SPY", "标普500指数 ETF (SPDR S&P 500)"),
            ("IWY", "罗素Top200成长 ETF (iShares)"),
            ("AVUV", "美国小盘价值 ETF (Avantis)"),
            ("VGT", "信息技术 ETF (Vanguard Info Tech)"),
            ("SMH", "半导体 ETF (VanEck Semiconductor)"),
            ("SOXX", "半导体 ETF (iShares Semiconductor)"),
            ("TQQQ", "三倍做多纳指100 (ProShares UltraPro QQQ)"),
            ("SOXL", "三倍做多半导体 (Direxion Daily Semi Bull)"),
            ("NVDL", "两倍做多英伟达 (GraniteShares 2x NVDA)"),
            ("AAPU", "两倍做多苹果 (Direxion Daily AAPL Bull 2X)"),
            ("GLD", "SPDR 黄金实物 ETF"),
            ("GLDM", "SPDR 迷你低费率黄金 ETF"),
            ("SLV", "iShares 白银信托 ETF"),
            ("USO", "美国原油基金 ETF"),
            ("BNO", "布伦特原油基金 ETF"),
            ("UNG", "美国天然气基金 ETF"),
            ("CPER", "美国铜指数基金 ETF"),
            ("DBC", "大宗商品全商品指数 ETF"),
            ("QLD", "两倍做多纳指100 (ProShares Ultra QQQ)"),
            ("SNXX", "三倍做多半导体追踪产品 (SNXX)"),
            ("EWZ", "iShares MSCI 巴西 ETF"),
        ],
    ),
    (
        "grp-02-short-etf",
        "02 做空｜反向ETF",
        2,
        [
            ("SQQQ", "三倍做空纳指100 (ProShares UltraPro Short QQQ)"),
            ("SOXS", "三倍做空半导体 (Direxion Daily Semi Bear)"),
            ("GLL", "两倍做空黄金 (ProShares UltraShort Gold)"),
            ("ZSL", "两倍做空白银 (ProShares UltraShort Silver)"),
            ("YANG", "三倍做空富时中国50 (Direxion FTSE China Bear)"),
            ("DAMD", "两倍做空AMD (Direxion Daily AMD Bear)"),
            ("ANDD", "两倍做空亚马逊 (ANDD Bear ETF)"),
            ("MUZ", "做空美光科技 (Direxion/单股反向 MUZ)"),
            ("SNDQ", "反向纳斯达克/追踪做空产品 (SNDQ)"),
            ("SKDD", "反向单股做空 ETF (SKDD)"),
        ],
    ),
    (
        "grp-03-us-stocks",
        "03 观察｜美股个股",
        3,
        [
            ("TEM", "Tempus AI (精准医疗AI)"),
            ("VST", "Vistra Corp. (AI数据中心电力)"),
            ("STX", "Seagate Technology (希捷科技)"),
            ("V", "Visa Inc."),
            ("KO", "Coca-Cola (可口可乐)"),
            ("WMT", "Walmart (沃尔玛)"),
            ("AMZN", "Amazon.com (亚马逊)"),
            ("MU", "Micron Technology (美光科技)"),
            ("CL", "Colgate-Palmolive (高露洁)"),
            ("WDC", "Western Digital (西部数据)"),
            ("WM", "Waste Management (美国废物管理)"),
            ("COST", "Costco Wholesale (好市多)"),
            ("SPCX", "Space Exploration / SPAC ETF (SPCX)"),
            ("PG", "Procter & Gamble (宝洁)"),
            ("META", "Meta Platforms"),
            ("AMD", "Advanced Micro Devices"),
            ("AAPL", "Apple Inc. (苹果)"),
            ("SKHY", "SK海力士概念/美股 ADR (SKHY)"),
            ("BRK-B", "Berkshire Hathaway Class B (伯克希尔 B)"),
            ("MSFT", "Microsoft Corp. (微软)"),
            ("PANW", "Palo Alto Networks (派拓网络)"),
            ("ANT", "ANT (美股代码 ANT)"),
            ("NFLX", "Netflix Inc. (奈飞)"),
            ("FTNT", "Fortinet Inc. (飞塔信息)"),
            ("AVGO", "Broadcom Inc. (博通)"),
            ("TSLA", "Tesla, Inc. (特斯拉)"),
            ("TTWO", "Take-Two Interactive"),
            ("DUOL", "Duolingo (多邻国)"),
            ("GOOGL", "Alphabet Class A (谷歌 A)"),
            ("QCOM", "Qualcomm Inc. (高通)"),
            ("GOOG", "Alphabet Class C (谷歌 C)"),
            ("TSM", "TSMC ADR (台积电)"),
            ("U", "Unity Software"),
            ("CRWD", "CrowdStrike Holdings"),
            ("NVDA", "NVIDIA Corp. (英伟达)"),
            ("INTC", "Intel Corp. (英特尔)"),
            ("SNDK", "SanDisk Corp. (闪迪)"),
        ],
    ),
    (
        "grp-04-asia",
        "04 观察｜亚洲市场",
        4,
        [
            ("^N225", "日经225指数 (Nikkei 225)"),
            ("^KS200", "韩国 KOSPI 200 指数"),
            ("006204.TW", "永丰台湾加权 ETF (006204.TW)"),
            ("EWJ", "iShares MSCI 日本 ETF"),
            ("EWY", "iShares MSCI 韩国 ETF"),
            ("EWT", "iShares MSCI 台湾 ETF"),
            ("510210.SS", "富国上证综指 ETF (510210.SS)"),
            ("^HSI", "香港恒生指数 (Hang Seng Index)"),
            ("HSTECH.HK", "恒生科技指数 (HSTECH.HK)"),
            ("510300.SS", "华泰柏瑞沪深300 ETF (510300.SS)"),
            ("159915.SZ", "易方达创业板 ETF (159915.SZ)"),
            ("2800.HK", "盈富基金 (2800.HK)"),
            ("ASHR", "Xtrackers 嘉实沪深300中国A股 ETF"),
            ("FXI", "iShares 中国大盘股 ETF"),
            ("KWEB", "KraneShares 中国海外互联网 ETF"),
        ],
    ),
    (
        "grp-05-dividend-cash",
        "05 观察｜红利与现金",
        5,
        [
            ("HDV", "iShares 核心高股息 ETF"),
            ("SCHD", "嘉信美国红利股票 ETF"),
            ("XLP", "日常消费品行业 ETF (SPDR Consumer Staples)"),
            ("VDC", "Vanguard 必需消费品 ETF"),
            ("QQQX", "Nuveen 纳斯达克100备兑看涨基金"),
            ("SGOV", "iShares 0-3月美国短期国债 ETF"),
            ("BOXX", "Alpha Architect 1-3月期权箱体国债 ETF"),
        ],
    ),
    (
        "grp-06-macro",
        "06 观察｜宏观行情",
        6,
        [
            ("^VIX", "CBOE 标普500恐慌指数 VIX"),
            ("^VXN", "CBOE 纳斯达克100波动率指数 VXN"),
            ("EURUSD=X", "欧元/美元 (EUR/USD)"),
            ("GBPUSD=X", "英镑/美元 (GBP/USD)"),
            ("USDJPY=X", "美元/日元 (USD/JPY)"),
            ("GC=F", "COMEX 黄金期货 / 国际金价 (USGOLD)"),
            ("SI=F", "COMEX 白银期货 / 国际银价 (XAGUSD)"),
        ],
    ),
]


def import_user_watchlist(db_path: str | None = None) -> dict[str, int]:
    """幂等写入用户 6 个自选分组与全部 106 个唯一标的。"""
    target_db = db_path or settings.openview_db_path
    init_db(target_db)
    now_ts = int(time.time())
    counts: dict[str, int] = {}
    total_symbols = 0

    with get_db(target_db) as conn:
        for group_id, group_name, group_order, items in USER_WATCHLIST_GROUPS:
            conn.execute(
                """
                INSERT INTO watchlist_groups (id, name, sort_order, created_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    sort_order = excluded.sort_order
                """,
                (group_id, group_name, group_order, now_ts),
            )
            for idx, (symbol, display_name) in enumerate(items):
                global_order = group_order * 100 + idx
                conn.execute(
                    """
                    INSERT INTO watchlist (symbol, name, category, sort_order, added_at, group_id)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(symbol) DO UPDATE SET
                        name = excluded.name,
                        category = excluded.category,
                        sort_order = excluded.sort_order,
                        group_id = excluded.group_id
                    """,
                    (symbol, display_name, group_name, global_order, now_ts, group_id),
                )
            counts[group_name] = len(items)
            total_symbols += len(items)

    counts["total"] = total_symbols
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="导入 OpenView 用户 6 组自选清单")
    parser.add_argument("--db-path", default=None, help="指定 SQLite 数据库路径")
    args = parser.parse_args()
    summary = import_user_watchlist(args.db_path)
    for k, v in summary.items():
        print(f"{k}: {v}")


if __name__ == "__main__":
    main()
