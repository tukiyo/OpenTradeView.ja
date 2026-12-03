"""实时纸面模拟交易（Paper Trading）撮合、持仓与委托管理路由。"""

import time
import uuid

from fastapi import APIRouter, HTTPException, Request

from app.db import get_db
from app.models import (
    PaperAccountModel,
    PaperAccountSnapshot,
    PaperCloseRequest,
    PaperEvaluateRequest,
    PaperOrderCreateRequest,
    PaperOrderModel,
    PaperPositionModel,
    PaperPositionPatchRequest,
    PaperResetRequest,
)

router = APIRouter(prefix="/api/paper", tags=["paper"])

DEFAULT_ACCOUNT_ID = "default"


def _ensure_account(conn, account_id: str = DEFAULT_ACCOUNT_ID):
    row = conn.execute("SELECT * FROM paper_accounts WHERE id = ?", (account_id,)).fetchone()
    if row is None:
        now = int(time.time())
        conn.execute(
            "INSERT INTO paper_accounts (id, name, initial_cash, cash, updated_at) VALUES (?, ?, ?, ?, ?)",
            (account_id, "默认模拟账户", 100000.0, 100000.0, now),
        )
        row = conn.execute("SELECT * FROM paper_accounts WHERE id = ?", (account_id,)).fetchone()
    return row


def _build_snapshot(conn, account_id: str = DEFAULT_ACCOUNT_ID, events: list[str] | None = None) -> PaperAccountSnapshot:
    acc = _ensure_account(conn, account_id)
    pos_rows = conn.execute(
        "SELECT * FROM paper_positions WHERE account_id = ? ORDER BY opened_at DESC",
        (account_id,),
    ).fetchall()
    ord_rows = conn.execute(
        "SELECT * FROM paper_orders WHERE account_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100",
        (account_id,),
    ).fetchall()

    return PaperAccountSnapshot(
        account=PaperAccountModel(
            id=str(acc["id"]),
            name=str(acc["name"]),
            initial_cash=float(acc["initial_cash"]),
            cash=float(acc["cash"]),
            updated_at=int(acc["updated_at"]),
        ),
        positions=[
            PaperPositionModel(
                id=str(r["id"]),
                account_id=str(r["account_id"]),
                symbol=str(r["symbol"]),
                side=str(r["side"]),
                qty=float(r["qty"]),
                avg_price=float(r["avg_price"]),
                stop_loss=float(r["stop_loss"]) if r["stop_loss"] is not None else None,
                take_profit=float(r["take_profit"]) if r["take_profit"] is not None else None,
                opened_at=int(r["opened_at"]),
            )
            for r in pos_rows
        ],
        orders=[
            PaperOrderModel(
                id=str(r["id"]),
                account_id=str(r["account_id"]),
                symbol=str(r["symbol"]),
                side=str(r["side"]),
                order_type=str(r["order_type"]),
                qty=float(r["qty"]),
                limit_price=float(r["limit_price"]) if r["limit_price"] is not None else None,
                stop_loss=float(r["stop_loss"]) if r["stop_loss"] is not None else None,
                take_profit=float(r["take_profit"]) if r["take_profit"] is not None else None,
                status=str(r["status"]),
                filled_price=float(r["filled_price"]) if r["filled_price"] is not None else None,
                realized_pnl=float(r["realized_pnl"]) if r["realized_pnl"] is not None else None,
                created_at=int(r["created_at"]),
                filled_at=int(r["filled_at"]) if r["filled_at"] is not None else None,
            )
            for r in ord_rows
        ],
        triggered_events=events or [],
    )


async def _resolve_market_price(request: Request, symbol: str, ref_price: float | None) -> float:
    if ref_price is not None and ref_price > 0:
        return float(ref_price)
    provider = request.app.state.provider
    try:
        q = await provider.fetch_quote(symbol)
        if q.price is not None and q.price > 0:
            return float(q.price)
    except Exception:
        pass
    bar_store = request.app.state.bar_store
    bars, _ = bar_store.read_cached_bars(symbol, "5m", limit=1)
    if not bars:
        bars, _ = bar_store.read_cached_bars(symbol, "1d", limit=1)
    if bars:
        return float(bars[-1].close)
    raise HTTPException(status_code=400, detail=f"无法获取 {symbol} 当前价格，请稍后重试或传入参考价")


def _execute_fill(
    conn,
    symbol: str,
    side: str,
    qty: float,
    fill_price: float,
    stop_loss: float | None,
    take_profit: float | None,
    now_ts: int,
) -> float | None:
    """按有符号持仓现金账本执行成交：equity = cash + sum(signed_qty * price)。返回本单已实现盈亏。"""
    acc = _ensure_account(conn, DEFAULT_ACCOUNT_ID)
    cash = float(acc["cash"])
    signed_order_qty = qty if side == "buy" else -qty

    # 现金流变化：买入扣钱，卖出收钱
    cash -= signed_order_qty * fill_price

    pos_row = conn.execute(
        "SELECT * FROM paper_positions WHERE account_id = ? AND symbol = ?",
        (DEFAULT_ACCOUNT_ID, symbol),
    ).fetchone()

    realized_pnl: float | None = None
    if pos_row is None:
        new_side = "long" if signed_order_qty > 0 else "short"
        conn.execute(
            """
            INSERT INTO paper_positions (id, account_id, symbol, side, qty, avg_price, stop_loss, take_profit, opened_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                DEFAULT_ACCOUNT_ID,
                symbol,
                new_side,
                abs(signed_order_qty),
                fill_price,
                stop_loss,
                take_profit,
                now_ts,
            ),
        )
    else:
        cur_signed = float(pos_row["qty"]) if pos_row["side"] == "long" else -float(pos_row["qty"])
        cur_avg = float(pos_row["avg_price"])
        next_signed = cur_signed + signed_order_qty

        if (cur_signed > 0 and signed_order_qty > 0) or (cur_signed < 0 and signed_order_qty < 0):
            # 同向加仓重算持仓均价
            total_abs = abs(cur_signed) + abs(signed_order_qty)
            new_avg = (abs(cur_signed) * cur_avg + abs(signed_order_qty) * fill_price) / total_abs
            new_sl = stop_loss if stop_loss is not None else pos_row["stop_loss"]
            new_tp = take_profit if take_profit is not None else pos_row["take_profit"]
            conn.execute(
                "UPDATE paper_positions SET qty = ?, avg_price = ?, stop_loss = ?, take_profit = ? WHERE id = ?",
                (total_abs, round(new_avg, 6), new_sl, new_tp, pos_row["id"]),
            )
        else:
            # 反向减仓、全平或反手开仓
            closed_abs = min(abs(cur_signed), abs(signed_order_qty))
            if cur_signed > 0:
                realized_pnl = round((fill_price - cur_avg) * closed_abs, 4)
            else:
                realized_pnl = round((cur_avg - fill_price) * closed_abs, 4)

            if abs(next_signed) < 1e-8:
                conn.execute("DELETE FROM paper_positions WHERE id = ?", (pos_row["id"],))
            elif (cur_signed > 0 and next_signed > 0) or (cur_signed < 0 and next_signed < 0):
                conn.execute(
                    "UPDATE paper_positions SET qty = ? WHERE id = ?",
                    (abs(next_signed), pos_row["id"]),
                )
            else:
                new_side = "long" if next_signed > 0 else "short"
                conn.execute(
                    """
                    UPDATE paper_positions
                    SET side = ?, qty = ?, avg_price = ?, stop_loss = ?, take_profit = ?, opened_at = ?
                    WHERE id = ?
                    """,
                    (new_side, abs(next_signed), fill_price, stop_loss, take_profit, now_ts, pos_row["id"]),
                )

    conn.execute(
        "UPDATE paper_accounts SET cash = ?, updated_at = ? WHERE id = ?",
        (round(cash, 4), now_ts, DEFAULT_ACCOUNT_ID),
    )
    return realized_pnl


@router.get("/account", response_model=PaperAccountSnapshot)
def get_paper_account(request: Request):
    with get_db(request.app.state.db_path) as conn:
        return _build_snapshot(conn)


@router.post("/reset", response_model=PaperAccountSnapshot)
def reset_paper_account(request: Request, body: PaperResetRequest | None = None):
    cash = float(body.initial_cash) if body else 100000.0
    now_ts = int(time.time())
    with get_db(request.app.state.db_path) as conn:
        _ensure_account(conn)
        conn.execute("DELETE FROM paper_positions WHERE account_id = ?", (DEFAULT_ACCOUNT_ID,))
        conn.execute("DELETE FROM paper_orders WHERE account_id = ?", (DEFAULT_ACCOUNT_ID,))
        conn.execute(
            "UPDATE paper_accounts SET initial_cash = ?, cash = ?, updated_at = ? WHERE id = ?",
            (cash, cash, now_ts, DEFAULT_ACCOUNT_ID),
        )
        return _build_snapshot(conn)


@router.get("/orders", response_model=list[PaperOrderModel])
def list_paper_orders(request: Request):
    with get_db(request.app.state.db_path) as conn:
        return _build_snapshot(conn).orders


@router.post("/orders", response_model=PaperAccountSnapshot)
async def create_paper_order(request: Request, body: PaperOrderCreateRequest):
    sym = body.symbol.strip().upper()
    now_ts = int(time.time())
    if body.order_type == "limit":
        if body.limit_price is None:
            raise HTTPException(status_code=400, detail="限价单必须填写 limit_price")
        with get_db(request.app.state.db_path) as conn:
            _ensure_account(conn)
            conn.execute(
                """
                INSERT INTO paper_orders
                (id, account_id, symbol, side, order_type, qty, limit_price, stop_loss, take_profit, status, created_at)
                VALUES (?, ?, ?, ?, 'limit', ?, ?, ?, ?, 'pending', ?)
                """,
                (
                    str(uuid.uuid4()),
                    DEFAULT_ACCOUNT_ID,
                    sym,
                    body.side,
                    body.qty,
                    body.limit_price,
                    body.stop_loss,
                    body.take_profit,
                    now_ts,
                ),
            )
            return _build_snapshot(conn)

    fill_price = await _resolve_market_price(request, sym, body.reference_price)
    with get_db(request.app.state.db_path) as conn:
        realized = _execute_fill(conn, sym, body.side, body.qty, fill_price, body.stop_loss, body.take_profit, now_ts)
        conn.execute(
            """
            INSERT INTO paper_orders
            (id, account_id, symbol, side, order_type, qty, limit_price, stop_loss, take_profit, status, filled_price, realized_pnl, created_at, filled_at)
            VALUES (?, ?, ?, ?, 'market', ?, NULL, ?, ?, 'filled', ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                DEFAULT_ACCOUNT_ID,
                sym,
                body.side,
                body.qty,
                body.stop_loss,
                body.take_profit,
                fill_price,
                realized,
                now_ts,
                now_ts,
            ),
        )
        return _build_snapshot(conn)


@router.delete("/orders/{order_id}", response_model=PaperAccountSnapshot)
def cancel_paper_order(request: Request, order_id: str):
    with get_db(request.app.state.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM paper_orders WHERE id = ? AND account_id = ?",
            (order_id, DEFAULT_ACCOUNT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="委托单不存在")
        if row["status"] != "pending":
            raise HTTPException(status_code=400, detail="仅挂单中的限价委托可以撤单")
        conn.execute("UPDATE paper_orders SET status = 'cancelled' WHERE id = ?", (order_id,))
        return _build_snapshot(conn)


@router.post("/positions/{symbol}/close", response_model=PaperAccountSnapshot)
async def close_paper_position(request: Request, symbol: str, body: PaperCloseRequest | None = None):
    sym = symbol.strip().upper()
    with get_db(request.app.state.db_path) as conn:
        pos = conn.execute(
            "SELECT * FROM paper_positions WHERE account_id = ? AND symbol = ?",
            (DEFAULT_ACCOUNT_ID, sym),
        ).fetchone()
    if pos is None:
        raise HTTPException(status_code=404, detail=f"{sym} 当前无模拟持仓")

    fill_price = await _resolve_market_price(request, sym, body.reference_price if body else None)
    now_ts = int(time.time())
    close_side = "sell" if pos["side"] == "long" else "buy"
    qty = float(pos["qty"])

    with get_db(request.app.state.db_path) as conn:
        realized = _execute_fill(conn, sym, close_side, qty, fill_price, None, None, now_ts)
        conn.execute(
            """
            INSERT INTO paper_orders
            (id, account_id, symbol, side, order_type, qty, status, filled_price, realized_pnl, created_at, filled_at)
            VALUES (?, ?, ?, ?, 'market', ?, 'filled', ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), DEFAULT_ACCOUNT_ID, sym, close_side, qty, fill_price, realized, now_ts, now_ts),
        )
        return _build_snapshot(conn)


@router.patch("/positions/{symbol}", response_model=PaperAccountSnapshot)
def update_paper_position(request: Request, symbol: str, body: PaperPositionPatchRequest):
    sym = symbol.strip().upper()
    with get_db(request.app.state.db_path) as conn:
        pos = conn.execute(
            "SELECT * FROM paper_positions WHERE account_id = ? AND symbol = ?",
            (DEFAULT_ACCOUNT_ID, sym),
        ).fetchone()
        if pos is None:
            raise HTTPException(status_code=404, detail=f"{sym} 当前无模拟持仓")
        next_sl = None if body.clear_stop_loss else (body.stop_loss if body.stop_loss is not None else pos["stop_loss"])
        next_tp = None if body.clear_take_profit else (body.take_profit if body.take_profit is not None else pos["take_profit"])
        conn.execute(
            "UPDATE paper_positions SET stop_loss = ?, take_profit = ? WHERE id = ?",
            (next_sl, next_tp, pos["id"]),
        )
        return _build_snapshot(conn)


@router.post("/evaluate", response_model=PaperAccountSnapshot)
def evaluate_paper_price(request: Request, body: PaperEvaluateRequest):
    """根据最新行情价检查触发限价单以及持仓的 SL/TP 自动平仓。"""
    sym = body.symbol.strip().upper()
    price = float(body.price)
    now_ts = int(time.time())
    events: list[str] = []

    with get_db(request.app.state.db_path) as conn:
        # 1. 检查 pending 限价单
        pending = conn.execute(
            "SELECT * FROM paper_orders WHERE account_id = ? AND symbol = ? AND status = 'pending' ORDER BY created_at ASC",
            (DEFAULT_ACCOUNT_ID, sym),
        ).fetchall()
        for ord_row in pending:
            lp = float(ord_row["limit_price"] or 0)
            if lp <= 0:
                continue
            hit = (ord_row["side"] == "buy" and price <= lp) or (ord_row["side"] == "sell" and price >= lp)
            if hit:
                sl = float(ord_row["stop_loss"]) if ord_row["stop_loss"] is not None else None
                tp = float(ord_row["take_profit"]) if ord_row["take_profit"] is not None else None
                realized = _execute_fill(conn, sym, ord_row["side"], float(ord_row["qty"]), lp, sl, tp, now_ts)
                conn.execute(
                    "UPDATE paper_orders SET status = 'filled', filled_price = ?, realized_pnl = ?, filled_at = ? WHERE id = ?",
                    (lp, realized, now_ts, ord_row["id"]),
                )
                events.append(f"{sym} 限价{('买' if ord_row['side']=='buy' else '卖')}单已按 {lp:.2f} 成交")

        # 2. 检查当前持仓止损 / 止盈
        pos = conn.execute(
            "SELECT * FROM paper_positions WHERE account_id = ? AND symbol = ?",
            (DEFAULT_ACCOUNT_ID, sym),
        ).fetchone()
        if pos is not None:
            sl = float(pos["stop_loss"]) if pos["stop_loss"] is not None else None
            tp = float(pos["take_profit"]) if pos["take_profit"] is not None else None
            reason = ""
            if pos["side"] == "long":
                if sl is not None and price <= sl:
                    reason = "止损平多"
                elif tp is not None and price >= tp:
                    reason = "止盈平多"
            else:
                if sl is not None and price >= sl:
                    reason = "止损平空"
                elif tp is not None and price <= tp:
                    reason = "止盈平空"

            if reason:
                close_side = "sell" if pos["side"] == "long" else "buy"
                qty = float(pos["qty"])
                realized = _execute_fill(conn, sym, close_side, qty, price, None, None, now_ts)
                conn.execute(
                    """
                    INSERT INTO paper_orders
                    (id, account_id, symbol, side, order_type, qty, status, filled_price, realized_pnl, created_at, filled_at)
                    VALUES (?, ?, ?, ?, 'market', ?, 'filled', ?, ?, ?, ?)
                    """,
                    (str(uuid.uuid4()), DEFAULT_ACCOUNT_ID, sym, close_side, qty, price, realized, now_ts, now_ts),
                )
                events.append(f"{sym} 触发{reason} @ {price:.2f} (盈亏 {realized or 0:+.2f})")

        return _build_snapshot(conn, events=events)
