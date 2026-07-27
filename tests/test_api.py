"""API 레벨 테스트 — httpx ASGI transport로 실제 라우트를 호출한다."""

from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient

from app import main as app_main
from app.domain import AnalyzeRequest
from app.services.db import init_db


def _client() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app_main.app), base_url="http://test")


def test_analyze_request_accepts_camel_and_snake():
    assert AnalyzeRequest.model_validate({"symbol": "005930", "companyName": "삼성전자"}).company_name == "삼성전자"
    assert AnalyzeRequest.model_validate({"symbol": "005930", "company_name": "삼성전자"}).company_name == "삼성전자"


@pytest.mark.asyncio
async def test_market_order_simulated_in_paper_mode(monkeypatch):
    async def fake_quotes(symbols):
        return [{"symbol": s, "name": s, "price": 100_000.0, "changeRate": 0.0} for s in symbols]

    monkeypatch.setattr(app_main.market_feed, "quotes", fake_quotes)
    monkeypatch.setattr(app_main.settings, "trading_mode", "paper")
    async with _client() as client:
        response = await client.post("/api/broker/orders", json={
            "symbol": "005930", "side": "BUY", "orderType": "MARKET", "quantity": 1,
        })
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "SIMULATED"
    assert body["risk"]["estimated_value"] == 100_000


@pytest.mark.asyncio
async def test_market_order_rejected_without_quote(monkeypatch):
    async def no_quotes(symbols):
        return []

    monkeypatch.setattr(app_main.market_feed, "quotes", no_quotes)
    async with _client() as client:
        response = await client.post("/api/broker/orders", json={
            "symbol": "005930", "side": "BUY", "orderType": "MARKET", "quantity": 1,
        })
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_stream_unknown_run_returns_404():
    await init_db()
    async with _client() as client:
        response = await client.get(f"/api/runs/{uuid4()}/events")
    assert response.status_code == 404
