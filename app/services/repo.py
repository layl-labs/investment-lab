"""DB 저장소 함수 모음 — 런/이벤트/워치리스트."""

import re
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import delete, select

from app.domain import DebateEvent
from app.services.db import EventRow, RunRow, SubscriberRow, WatchlistRow, session_factory

GRADE_RE = re.compile(r"\b(BUY|OVERWEIGHT|HOLD|UNDERWEIGHT|SELL)\b")


def _iso(dt: datetime | None) -> str | None:
    """SQLite는 tz를 버리므로, naive datetime은 UTC로 명시해서 내보낸다."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def extract_grade(content: str) -> str | None:
    match = GRADE_RE.search(content[:120])
    return match.group(1) if match else None


# ---------- 런 ----------

async def create_run(run_id: str, symbol: str, company_name: str, market: str, price_at_run: float | None) -> None:
    async with session_factory() as session:
        session.add(RunRow(
            id=run_id, symbol=symbol, company_name=company_name,
            market=market, price_at_run=price_at_run,
        ))
        await session.commit()


async def set_run_price(run_id: str, price: float) -> None:
    async with session_factory() as session:
        run = await session.get(RunRow, run_id)
        if run:
            run.price_at_run = price
            await session.commit()


async def record_decision(run_id: str, content: str) -> None:
    async with session_factory() as session:
        run = await session.get(RunRow, run_id)
        if run:
            run.grade = extract_grade(content)
            run.decision_content = content
            await session.commit()


async def finish_run(run_id: str, status: str) -> None:
    async with session_factory() as session:
        run = await session.get(RunRow, run_id)
        if run:
            run.status = status
            run.finished_at = datetime.now(timezone.utc)
            await session.commit()


def _run_dict(row: RunRow) -> dict[str, Any]:
    return {
        "id": row.id, "symbol": row.symbol, "companyName": row.company_name,
        "market": row.market, "status": row.status, "grade": row.grade,
        "priceAtRun": row.price_at_run,
        "createdAt": _iso(row.created_at),
        "finishedAt": _iso(row.finished_at),
    }


async def get_run(run_id: str) -> dict[str, Any] | None:
    async with session_factory() as session:
        row = await session.get(RunRow, run_id)
    return _run_dict(row) if row else None


async def fail_stale_runs() -> int:
    """서버 재시작으로 실행 태스크가 사라진 running 런을 error로 마감한다.
    안 하면 SSE 구독이 영원히 기다리고 성적표에도 유령 run이 남는다."""
    async with session_factory() as session:
        rows = (await session.scalars(select(RunRow).where(RunRow.status == "running"))).all()
        for row in rows:
            row.status = "error"
            row.finished_at = datetime.now(timezone.utc)
        await session.commit()
    return len(rows)


async def list_runs(symbol: str | None = None, limit: int = 30) -> list[dict[str, Any]]:
    async with session_factory() as session:
        query = select(RunRow).order_by(RunRow.created_at.desc()).limit(limit)
        if symbol:
            query = query.where(RunRow.symbol == symbol)
        rows = (await session.scalars(query)).all()
    return [_run_dict(row) for row in rows]


async def latest_grades(symbols: list[str]) -> dict[str, dict[str, Any]]:
    """심볼별 가장 최근 완료 런의 등급 요약 (워치리스트 카드용)."""
    if not symbols:
        return {}
    async with session_factory() as session:
        query = (
            select(RunRow)
            .where(RunRow.symbol.in_(symbols), RunRow.grade.is_not(None))
            .order_by(RunRow.created_at.desc())
        )
        rows = (await session.scalars(query)).all()
    result: dict[str, dict[str, Any]] = {}
    for row in rows:
        if row.symbol not in result:
            result[row.symbol] = {
                "runId": row.id, "grade": row.grade,
                "priceAtRun": row.price_at_run, "createdAt": _iso(row.created_at),
            }
    return result


async def latest_decision(symbol: str, exclude_run_id: str | None = None) -> dict[str, Any] | None:
    """직전 위원회 결정 (연속성 컨텍스트용)."""
    async with session_factory() as session:
        query = (
            select(RunRow)
            .where(RunRow.symbol == symbol, RunRow.grade.is_not(None), RunRow.status == "finished")
            .order_by(RunRow.created_at.desc())
            .limit(2)
        )
        rows = (await session.scalars(query)).all()
    for row in rows:
        if exclude_run_id and row.id == exclude_run_id:
            continue
        return {
            "grade": row.grade,
            "content": row.decision_content or "",
            "priceAtRun": row.price_at_run,
            "createdAt": _iso(row.created_at),
        }
    return None


# ---------- 이벤트 ----------

async def save_event(event: DebateEvent) -> None:
    async with session_factory() as session:
        session.add(EventRow(
            id=event.id, run_id=event.run_id, type=event.type.value,
            agent=event.agent, phase=event.phase, content=event.content,
            meta=event.metadata, created_at=event.created_at,
        ))
        await session.commit()


async def get_run_events(run_id: str) -> list[dict[str, Any]]:
    async with session_factory() as session:
        rows = (await session.scalars(
            select(EventRow).where(EventRow.run_id == run_id).order_by(EventRow.created_at)
        )).all()
    return [{
        "id": row.id, "run_id": row.run_id, "type": row.type, "agent": row.agent,
        "phase": row.phase, "content": row.content, "metadata": row.meta,
        "created_at": _iso(row.created_at),
    } for row in rows]


# ---------- 워치리스트 ----------

async def watchlist_all() -> list[dict[str, Any]]:
    async with session_factory() as session:
        rows = (await session.scalars(select(WatchlistRow).order_by(WatchlistRow.added_at))).all()
    return [{"symbol": row.symbol, "name": row.name, "market": row.market} for row in rows]


async def watchlist_add(symbol: str, name: str, market: str) -> None:
    async with session_factory() as session:
        existing = await session.get(WatchlistRow, symbol)
        if existing:
            existing.name = name or existing.name
            existing.market = market
        else:
            session.add(WatchlistRow(symbol=symbol, name=name, market=market))
        await session.commit()


async def watchlist_remove(symbol: str) -> None:
    async with session_factory() as session:
        await session.execute(delete(WatchlistRow).where(WatchlistRow.symbol == symbol))
        await session.commit()


# ---------- 텔레그램 구독자 ----------

async def subscribers_all() -> list[str]:
    async with session_factory() as session:
        rows = (await session.scalars(select(SubscriberRow))).all()
    return [row.chat_id for row in rows]


async def subscriber_add(chat_id: str, name: str) -> bool:
    """새 구독자면 True (환영 메시지 트리거용)."""
    async with session_factory() as session:
        if await session.get(SubscriberRow, chat_id):
            return False
        session.add(SubscriberRow(chat_id=chat_id, name=name))
        await session.commit()
        return True


async def subscriber_count() -> int:
    async with session_factory() as session:
        rows = (await session.scalars(select(SubscriberRow))).all()
    return len(rows)
