"""Python 策略回测引擎（基于 Backtesting.py）与默认 Pine / Python 脚本模板。"""

from __future__ import annotations

import ast
import math
import time
import uuid
from typing import Any

import numpy as np
import pandas as pd
from backtesting import Backtest, Strategy
from backtesting.lib import crossover

from app.db import get_db
from app.models import (
    BacktestEquityPointModel,
    BacktestMetricsModel,
    BacktestRunModel,
    BacktestTradeModel,
    BarModel,
)


def SMA(values: Any, n: int) -> pd.Series:
    return pd.Series(values).rolling(max(1, int(n))).mean()


def EMA(values: Any, n: int) -> pd.Series:
    return pd.Series(values).ewm(span=max(1, int(n)), adjust=False).mean()


def RSI(values: Any, n: int = 14) -> pd.Series:
    s = pd.Series(values, dtype=float)
    delta = s.diff()
    gain = delta.clip(lower=0.0).ewm(alpha=1.0 / max(1, int(n)), min_periods=max(1, int(n)), adjust=False).mean()
    loss = (-delta).clip(lower=0.0).ewm(alpha=1.0 / max(1, int(n)), min_periods=max(1, int(n)), adjust=False).mean()
    rs = gain / loss.replace(0.0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    rsi = rsi.where(loss > 0, np.where(gain > 0, 100.0, 50.0))
    return rsi.fillna(50.0)


def BOLL_UPPER(values: Any, n: int = 20, mult: float = 2.0) -> pd.Series:
    s = pd.Series(values, dtype=float)
    mid = s.rolling(max(2, int(n))).mean()
    std = s.rolling(max(2, int(n))).std()
    return mid + mult * std


def BOLL_LOWER(values: Any, n: int = 20, mult: float = 2.0) -> pd.Series:
    s = pd.Series(values, dtype=float)
    mid = s.rolling(max(2, int(n))).mean()
    std = s.rolling(max(2, int(n))).std()
    return mid - mult * std


DEFAULT_SCRIPTS: list[dict[str, Any]] = [
    {
        "id": "tpl-pine-sma-cross",
        "name": "双均线趋势策略 (Pine v5)",
        "engine": "pine",
        "code": """//@version=5
strategy("双均线趋势策略", overlay=true, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=95, commission_type=strategy.commission.percent, commission_value=0.1)
fastLen = input.int(10, "快线周期")
slowLen = input.int(30, "慢线周期")
fastMA = ta.sma(close, fastLen)
slowMA = ta.sma(close, slowLen)
plot(fastMA, title="快线 SMA", color=color.orange)
plot(slowMA, title="慢线 SMA", color=color.blue)
if ta.crossover(fastMA, slowMA)
    strategy.entry("做多", strategy.long)
if ta.crossunder(fastMA, slowMA)
    strategy.close("做多")
""",
        "params": {"fastLen": 10, "slowLen": 30},
    },
    {
        "id": "tpl-pine-rsi-reversion",
        "name": "RSI 超买超卖均值回归 (Pine v5)",
        "engine": "pine",
        "code": """//@version=5
strategy("RSI 均值回归", overlay=false, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=95, commission_type=strategy.commission.percent, commission_value=0.1)
rsiLen = input.int(14, "RSI 周期")
rsiVal = ta.rsi(close, rsiLen)
plot(rsiVal, title="RSI(14)", color=color.purple)
hline(70, "超买", color=color.red)
hline(30, "超卖", color=color.green)
if ta.crossover(rsiVal, 30)
    strategy.entry("超卖反弹", strategy.long)
if ta.crossunder(rsiVal, 70)
    strategy.close("超卖反弹")
""",
        "params": {"rsiLen": 14},
    },
    {
        "id": "tpl-pine-ema-ribbon",
        "name": "EMA 趋势通道指标 (Pine v5)",
        "engine": "pine",
        "code": """//@version=5
indicator("EMA 趋势通道", overlay=true)
ema20 = ta.ema(close, 20)
ema50 = ta.ema(close, 50)
ema200 = ta.ema(close, 200)
plot(ema20, title="EMA 20", color=color.green)
plot(ema50, title="EMA 50", color=color.yellow)
plot(ema200, title="EMA 200", color=color.red)
""",
        "params": {},
    },
    {
        "id": "tpl-py-sma-cross",
        "name": "双均线交叉回测 (Python)",
        "engine": "python",
        "code": """class SmaCrossStrategy(Strategy):
    n_fast = 10
    n_slow = 30

    def init(self):
        self.fast = self.I(SMA, self.data.Close, self.n_fast)
        self.slow = self.I(SMA, self.data.Close, self.n_slow)

    def next(self):
        if crossover(self.fast, self.slow):
            if self.position.is_short:
                self.position.close()
            if not self.position:
                self.buy()
        elif crossover(self.slow, self.fast):
            if self.position.is_long:
                self.position.close()
            if not self.position:
                self.sell()
""",
        "params": {"n_fast": 10, "n_slow": 30},
    },
    {
        "id": "tpl-py-rsi-reversion",
        "name": "RSI 均值回归策略 (Python)",
        "engine": "python",
        "code": """class RsiReversionStrategy(Strategy):
    rsi_period = 14
    lower = 32
    upper = 68

    def init(self):
        self.rsi = self.I(RSI, self.data.Close, self.rsi_period)

    def next(self):
        val = self.rsi[-1]
        if val < self.lower and not self.position:
            self.buy()
        elif val > self.upper and self.position.is_long:
            self.position.close()
""",
        "params": {"rsi_period": 14, "lower": 32, "upper": 68},
    },
    {
        "id": "tpl-py-boll-breakout",
        "name": "布林带通道突破 (Python)",
        "engine": "python",
        "code": """class BollBreakoutStrategy(Strategy):
    period = 20
    mult = 2.0

    def init(self):
        self.upper = self.I(BOLL_UPPER, self.data.Close, self.period, self.mult)
        self.lower = self.I(BOLL_LOWER, self.data.Close, self.period, self.mult)

    def next(self):
        price = self.data.Close[-1]
        if price > self.upper[-1] and not self.position:
            self.buy()
        elif price < self.lower[-1] and self.position.is_long:
            self.position.close()
""",
        "params": {"period": 20, "mult": 2.0},
    },
]


ALLOWED_MODULES = {"backtesting", "backtesting.lib", "pandas", "numpy", "math"}
FORBIDDEN_NAMES = {"__import__", "open", "eval", "exec", "compile", "globals", "locals", "vars", "getattr", "setattr"}


def seed_default_scripts(db_path: str | None = None) -> None:
    """当 scripts 表为空时写入默认 Pine / Python 策略模板。"""
    import json

    with get_db(db_path) as conn:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM scripts").fetchone()
        if row and row["cnt"] > 0:
            return
        now = int(time.time())
        conn.executemany(
            "INSERT OR IGNORE INTO scripts (id, name, engine, code, params_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            [
                (s["id"], s["name"], s["engine"], s["code"], json.dumps(s["params"], ensure_ascii=False), now)
                for s in DEFAULT_SCRIPTS
            ],
        )


def _validate_strategy_ast(code: str) -> None:
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        raise ValueError(f"策略语法错误: {exc}") from exc

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name not in ALLOWED_MODULES:
                    raise ValueError(f"受限沙箱禁止导入模块: {alias.name}")
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            if mod not in ALLOWED_MODULES:
                raise ValueError(f"受限沙箱禁止从模块导入: {mod}")
        elif isinstance(node, ast.Name) and node.id in FORBIDDEN_NAMES:
            raise ValueError(f"受限沙箱禁止调用标识符: {node.id}")
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise ValueError(f"受限沙箱禁止访问双下划线属性: {node.attr}")


def _safe_import(name: str, globals_: Any = None, locals_: Any = None, fromlist: Any = (), level: int = 0) -> Any:
    if name not in ALLOWED_MODULES:
        raise ImportError(f"沙箱禁止导入模块: {name}")
    return __import__(name, globals_, locals_, fromlist, level)


def _compile_strategy_class(code: str) -> type[Strategy]:
    _validate_strategy_ast(code)

    safe_builtins = {
        "__build_class__": __build_class__,
        "__import__": _safe_import,
        "abs": abs,
        "all": all,
        "any": any,
        "bool": bool,
        "dict": dict,
        "enumerate": enumerate,
        "float": float,
        "int": int,
        "len": len,
        "list": list,
        "max": max,
        "min": min,
        "range": range,
        "round": round,
        "set": set,
        "sorted": sorted,
        "str": str,
        "sum": sum,
        "tuple": tuple,
        "zip": zip,
        "Exception": Exception,
        "ValueError": ValueError,
    }
    namespace: dict[str, Any] = {
        "__builtins__": safe_builtins,
        "__name__": "__openview_strategy__",
        "Strategy": Strategy,
        "crossover": crossover,
        "pd": pd,
        "np": np,
        "math": math,
        "SMA": SMA,
        "EMA": EMA,
        "RSI": RSI,
        "BOLL_UPPER": BOLL_UPPER,
        "BOLL_LOWER": BOLL_LOWER,
    }
    exec(compile(code, "<openview_strategy>", "exec"), namespace, namespace)

    candidates = [
        obj
        for obj in namespace.values()
        if isinstance(obj, type) and issubclass(obj, Strategy) and obj is not Strategy
    ]
    if not candidates:
        raise ValueError("策略代码中必须定义一个继承自 Strategy 的策略类")
    return candidates[-1]


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return default
        return f
    except Exception:
        return default


def _to_unix_sec(val: Any) -> int:
    if isinstance(val, pd.Timestamp):
        return int(val.timestamp())
    return int(pd.Timestamp(val).timestamp())


def run_python_backtest(
    bars: list[BarModel],
    symbol: str,
    interval: str,
    code: str | None = None,
    script_id: str | None = None,
    initial_cash: float = 100000.0,
    commission: float = 0.001,
    slippage_bps: float = 0.0,
    params: dict[str, Any] | None = None,
) -> BacktestRunModel:
    """执行 Python Backtesting.py 策略回测并输出标准化指标、买卖点与净值曲线。"""
    if len(bars) < 20:
        raise ValueError(f"K 线数量不足（当前 {len(bars)} 根，回测至少需要 20 根历史 K 线）")

    effective_code = (code or "").strip() or DEFAULT_SCRIPTS[3]["code"]
    strategy_cls = _compile_strategy_class(effective_code)

    idx = pd.to_datetime([b.ts for b in bars], unit="s", utc=True)
    df = pd.DataFrame(
        {
            "Open": [float(b.open) for b in bars],
            "High": [float(b.high) for b in bars],
            "Low": [float(b.low) for b in bars],
            "Close": [float(b.close) for b in bars],
            "Volume": [float(b.volume) for b in bars],
        },
        index=idx,
    )
    # 过滤零或负价格并确保索引严格单调去重
    df = df[~df.index.duplicated(keep="last")].sort_index()
    df = df[(df["Open"] > 0) & (df["High"] > 0) & (df["Low"] > 0) & (df["Close"] > 0)]
    if len(df) < 20:
        raise ValueError("有效正向价格 K 线不足 20 根，无法回测")

    effective_commission = max(0.0, commission + max(0.0, slippage_bps) / 10000.0)
    bt = Backtest(
        df,
        strategy_cls,
        cash=initial_cash,
        commission=effective_commission,
        trade_on_close=True,
        finalize_trades=True,
    )
    run_kwargs: dict[str, Any] = {}
    if params:
        for k, v in params.items():
            if hasattr(strategy_cls, k):
                run_kwargs[k] = v

    stats = bt.run(**run_kwargs)

    metrics = BacktestMetricsModel(
        total_return_pct=round(_safe_float(stats.get("Return [%]")), 4),
        annual_return_pct=round(_safe_float(stats.get("Return (Ann.) [%]")), 4),
        win_rate_pct=round(_safe_float(stats.get("Win Rate [%]")), 2),
        profit_factor=round(_safe_float(stats.get("Profit Factor")), 3),
        max_drawdown_pct=round(abs(_safe_float(stats.get("Max. Drawdown [%]"))), 4),
        sharpe_ratio=round(_safe_float(stats.get("Sharpe Ratio")), 3),
        total_trades=int(_safe_float(stats.get("# Trades"), 0)),
        final_equity=round(_safe_float(stats.get("Equity Final [$]"), initial_cash), 2),
    )

    trades: list[BacktestTradeModel] = []
    raw_trades = getattr(stats, "_trades", None)
    if raw_trades is not None and not raw_trades.empty:
        for _, row in raw_trades.iterrows():
            size = _safe_float(row.get("Size"), 0.0)
            trades.append(
                BacktestTradeModel(
                    side="long" if size >= 0 else "short",
                    size=abs(size),
                    entry_time=_to_unix_sec(row["EntryTime"]),
                    exit_time=_to_unix_sec(row["ExitTime"]),
                    entry_price=round(_safe_float(row.get("EntryPrice")), 6),
                    exit_price=round(_safe_float(row.get("ExitPrice")), 6),
                    pnl=round(_safe_float(row.get("PnL")), 2),
                    return_pct=round(_safe_float(row.get("ReturnPct")) * 100.0, 4),
                )
            )

    equity_curve: list[BacktestEquityPointModel] = []
    raw_eq = getattr(stats, "_equity_curve", None)
    if raw_eq is not None and not raw_eq.empty:
        total_len = len(raw_eq)
        step = max(1, total_len // 500)
        indices = list(range(0, total_len, step))
        if indices[-1] != total_len - 1:
            indices.append(total_len - 1)
        for i in indices:
            ts_idx = raw_eq.index[i]
            eq_val = _safe_float(raw_eq["Equity"].iloc[i], initial_cash)
            equity_curve.append(BacktestEquityPointModel(time=_to_unix_sec(ts_idx), equity=round(eq_val, 2)))

    return BacktestRunModel(
        id=str(uuid.uuid4()),
        script_id=script_id,
        symbol=symbol.strip().upper(),
        interval=interval,
        metrics=metrics,
        trades=trades,
        equity_curve=equity_curve,
        created_at=int(time.time()),
    )
