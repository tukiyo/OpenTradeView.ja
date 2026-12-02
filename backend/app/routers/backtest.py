"""Python 策略回测执行与历史记录路由。"""

import json

from fastapi import APIRouter, HTTPException, Query, Request

from app.db import get_db
from app.models import (
    BacktestEquityPointModel,
    BacktestMetricsModel,
    BacktestRequest,
    BacktestRunModel,
    BacktestTradeModel,
)
from app.services.backtester import run_python_backtest

router = APIRouter(prefix="/api/backtest", tags=["backtest"])


def _row_to_run(row) -> BacktestRunModel:
    metrics_data = json.loads(row["metrics_json"])
    trades_data = json.loads(row["trades_json"])
    equity_data = json.loads(row["equity_json"])
    return BacktestRunModel(
        id=row["id"],
        script_id=row["script_id"],
        symbol=row["symbol"],
        interval=row["interval"],
        metrics=BacktestMetricsModel(**metrics_data),
        trades=[BacktestTradeModel(**t) for t in trades_data],
        equity_curve=[BacktestEquityPointModel(**pt) for pt in equity_data],
        created_at=row["created_at"],
    )


@router.post("/run", response_model=BacktestRunModel)
async def execute_backtest(request: Request, body: BacktestRequest):
    db_path = request.app.state.db_path
    bar_store = request.app.state.bar_store
    code = body.code
    params = dict(body.params)

    if body.script_id and not code:
        with get_db(db_path) as conn:
            row = conn.execute("SELECT * FROM scripts WHERE id = ?", (body.script_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="关联脚本不存在")
        if row["engine"] != "python":
            raise HTTPException(status_code=400, detail="后端回测接口仅执行 Python 策略脚本")
        code = row["code"]
        if not params and row["params_json"]:
            try:
                params = json.loads(row["params_json"])
            except Exception:
                pass

    try:
        bars_resp = await bar_store.get_bars(
            symbol=body.symbol,
            interval=body.interval,
            session_mode=body.session_mode,
            limit=1200,
            refresh=False,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"获取 {body.symbol} 回测行情失败: {exc}") from exc

    try:
        run = run_python_backtest(
            bars=bars_resp.bars,
            symbol=body.symbol,
            interval=body.interval,
            code=code,
            script_id=body.script_id,
            initial_cash=body.initial_cash,
            commission=body.commission,
            slippage_bps=body.slippage_bps,
            params=params,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"回测执行失败: {exc}") from exc

    with get_db(db_path) as conn:
        conn.execute(
            """
            INSERT INTO backtest_runs (id, script_id, symbol, interval, metrics_json, trades_json, equity_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run.id,
                run.script_id,
                run.symbol,
                run.interval,
                run.metrics.model_dump_json(),
                json.dumps([t.model_dump() for t in run.trades]),
                json.dumps([pt.model_dump() for pt in run.equity_curve]),
                run.created_at,
            ),
        )
    return run


@router.get("/runs", response_model=list[BacktestRunModel])
def list_backtest_runs(request: Request, limit: int = Query(default=20, ge=1, le=100)):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM backtest_runs ORDER BY created_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [_row_to_run(r) for r in rows]


@router.delete("/runs/{run_id}")
def delete_backtest_run(request: Request, run_id: str):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        res = conn.execute("DELETE FROM backtest_runs WHERE id = ?", (run_id,))
        if res.rowcount == 0:
            raise HTTPException(status_code=404, detail="回测记录不存在")
    return {"deleted": run_id}
