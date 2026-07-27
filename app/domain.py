from datetime import datetime, timezone
from enum import StrEnum
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class EventType(StrEnum):
    RUN_STARTED = "run.started"
    AGENT_MESSAGE = "agent.message"
    TOOL_CALL = "tool.call"
    DECISION = "decision"
    RISK_CHECK = "risk.check"
    RUN_FINISHED = "run.finished"
    ERROR = "error"


class DebateEvent(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    run_id: str
    type: EventType
    agent: str | None = None
    phase: str
    content: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class CamelRequest(BaseModel):
    """요청 바디는 snake_case와 camelCase 둘 다 받는다 (응답은 camelCase라 비대칭이었음)."""
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class AnalyzeRequest(CamelRequest):
    symbol: str = Field(pattern=r"^[0-9A-Z.\-]{1,20}$")
    company_name: str = ""
    market: Literal["KOSPI", "KOSDAQ"] = "KOSPI"


class WatchItemRequest(CamelRequest):
    symbol: str = Field(pattern=r"^[0-9A-Z.\-]{1,20}$")
    name: str = ""
    market: Literal["KOSPI", "KOSDAQ"] = "KOSPI"


class OrderRequest(CamelRequest):
    symbol: str = Field(pattern=r"^[0-9A-Z.\-]{1,20}$")
    side: Literal["BUY", "SELL"]
    order_type: Literal["LIMIT", "MARKET"] = "LIMIT"
    quantity: int = Field(gt=0)
    price: int | None = Field(default=None, gt=0)
    approval_token: str | None = None


class RiskResult(BaseModel):
    approved: bool
    reasons: list[str]
    estimated_value: int

