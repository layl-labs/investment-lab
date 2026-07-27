"""영속화 레이어 — SQLAlchemy async.

DATABASE_URL 하나로 추상화한다. 기본은 SQLite 파일(맥미니 셀프호스팅),
나중에 Postgres가 필요해지면 환경변수만 바꾸면 된다.
"""

from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Index, String, Text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.config import get_settings


class Base(DeclarativeBase):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


class RunRow(Base):
    __tablename__ = "runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    symbol: Mapped[str] = mapped_column(String(20), index=True)
    company_name: Mapped[str] = mapped_column(String(80), default="")
    market: Mapped[str] = mapped_column(String(10), default="KOSPI")
    status: Mapped[str] = mapped_column(String(12), default="running")  # running | finished | error
    grade: Mapped[str | None] = mapped_column(String(12), nullable=True)  # BUY..SELL
    decision_content: Mapped[str | None] = mapped_column(Text, nullable=True)
    price_at_run: Mapped[float | None] = mapped_column(Float, nullable=True)  # 성적표용 기준가
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EventRow(Base):
    __tablename__ = "events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    run_id: Mapped[str] = mapped_column(String(36), ForeignKey("runs.id"), index=True)
    type: Mapped[str] = mapped_column(String(20))
    agent: Mapped[str | None] = mapped_column(String(40), nullable=True)
    phase: Mapped[str] = mapped_column(String(30))
    content: Mapped[str] = mapped_column(Text)
    meta: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class SubscriberRow(Base):
    """텔레그램 구독자 — 봇에게 말을 건 사람은 자동 등록된다."""
    __tablename__ = "subscribers"

    chat_id: Mapped[str] = mapped_column(String(24), primary_key=True)
    name: Mapped[str] = mapped_column(String(80), default="")
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class WatchlistRow(Base):
    __tablename__ = "watchlist"

    symbol: Mapped[str] = mapped_column(String(20), primary_key=True)
    name: Mapped[str] = mapped_column(String(80), default="")
    market: Mapped[str] = mapped_column(String(10), default="KOSPI")
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


Index("ix_runs_symbol_created", RunRow.symbol, RunRow.created_at.desc())


def _make_engine():
    url = get_settings().database_url
    if url.startswith("sqlite"):
        # sqlite+aiosqlite:///data/ai_leader.db → 디렉토리 보장
        path = url.split("///", 1)[-1]
        if path and not path.startswith(":memory:"):
            Path(path).parent.mkdir(parents=True, exist_ok=True)
    return create_async_engine(url, echo=False)


engine = _make_engine()
session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
