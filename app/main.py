import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sse_starlette.sse import EventSourceResponse

from app.config import get_settings
from app.domain import AnalyzeRequest, EventType, OrderRequest, WatchItemRequest
from app.services import repo
from app.services.db import init_db
from app.services.debate import DebateRunner
from app.services.dart import DartClient
from app.services.event_store import event_store
from app.services.korea_data import KoreaMarketData
from app.services.market_feed import MarketFeed
from app.services.notify import TelegramNotifier
from app.services.openai_llm import OpenAILLM
from app.services.risk import RiskEngine
from app.services.scheduler import AutoAnalysisScheduler
from app.services.toss import TossInvestClient

settings = get_settings()
toss = TossInvestClient(settings)
dart = DartClient(settings)
risk = RiskEngine(settings)
llm = OpenAILLM(settings)
market_feed = MarketFeed(toss, dart)
runner = DebateRunner(event_store, settings, llm, KoreaMarketData(toss, dart))
notifier = TelegramNotifier(settings)
scheduler = AutoAnalysisScheduler(settings, runner, notifier)

@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    await repo.fail_stale_runs()
    scheduler.start()
    yield
    scheduler.stop()
    await llm.aclose()


app = FastAPI(title="Korea Trading Agents", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    # localhost 외에 127.0.0.1, WSL/LAN IP 등 어떤 호스트로 dev 서버에 접속해도 허용
    allow_origin_regex=r"https?://[^/]+:517\d",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "tradingMode": settings.trading_mode,
        "tossConfigured": toss.configured,
        "llmConfigured": llm.configured,
        "quickModel": settings.quick_model,
        "deepModel": settings.deep_model,
        "liveTradingEnabled": settings.live_trading_enabled,
    }


@app.post("/api/runs", status_code=202)
async def create_run(request: AnalyzeRequest):
    if not request.company_name:
        request.company_name = await market_feed.resolve_name(request.symbol)
    return {"runId": await runner.start(request)}


@app.get("/api/runs")
async def list_runs(symbol: str | None = None, limit: int = 30):
    return {"runs": await repo.list_runs(symbol, min(limit, 100))}


@app.get("/api/runs/{run_id}")
async def get_run(run_id: str):
    return {"events": await repo.get_run_events(run_id)}


@app.get("/api/watchlist")
async def get_watchlist():
    items = await repo.watchlist_all()
    symbols = [item["symbol"] for item in items]
    quotes = {q["symbol"]: q for q in await market_feed.quotes(symbols)}
    grades = await repo.latest_grades(symbols)
    return {"items": [{
        **item,
        "quote": quotes.get(item["symbol"]),
        "lastRun": grades.get(item["symbol"]),
    } for item in items]}


@app.post("/api/watchlist", status_code=201)
async def add_watch_item(request: WatchItemRequest):
    name = request.name or await market_feed.resolve_name(request.symbol)
    await repo.watchlist_add(request.symbol, name, request.market)
    return {"symbol": request.symbol, "name": name, "market": request.market}


@app.delete("/api/watchlist/{symbol}", status_code=204)
async def remove_watch_item(symbol: str):
    await repo.watchlist_remove(symbol)


@app.get("/api/runs/{run_id}/events")
async def stream_run(run_id: str):
    run = await repo.get_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="run을 찾을 수 없습니다.")

    # 서버 재시작 후에는 인메모리 스트림이 비어 있다 — 종료된 런은 DB 이벤트를
    # 재생하고 스트림을 닫는다. 안 그러면 구독이 영원히 대기한다.
    if run["status"] != "running" and not event_store.history(run_id):
        stored = await repo.get_run_events(run_id)

        async def replay():
            for item in stored:
                yield {"event": item["type"], "data": json.dumps(item, ensure_ascii=False)}
        return EventSourceResponse(replay())

    async def generate():
        async for item in event_store.subscribe(run_id):
            yield {"event": item.type.value, "data": item.model_dump_json()}
            if item.type in {EventType.RUN_FINISHED, EventType.ERROR}:
                break
    return EventSourceResponse(generate())


@app.get("/api/schedule")
async def schedule_status():
    # 상태 조회 겸 신규 구독자 반영 (프론트가 60초마다 폴링 → 환영 메시지도 이 주기로 나간다)
    try:
        await notifier.sync_subscribers()
    except Exception:
        pass
    return {
        "enabled": settings.auto_analysis_enabled,
        "nextRunAt": scheduler.next_run_at().isoformat(),
        "running": scheduler.running,
        "lastBatchAt": scheduler.last_batch_at,
        "lastBatch": scheduler.last_batch,
        "lastNotifyOk": scheduler.last_notify_ok,
        "telegramConfigured": notifier.configured,
        "subscriberCount": await repo.subscriber_count(),
    }


@app.post("/api/schedule/test-notify")
async def test_notify():
    """텔레그램 연결 테스트 — 구독자 전원에게 테스트 메시지."""
    if not notifier.configured:
        raise HTTPException(status_code=400, detail="TELEGRAM_BOT_TOKEN이 설정되지 않았습니다.")
    ok = await notifier.send("🦦 <b>AI리더 투자연구소</b> 테스트 알림입니다. 연결 정상!")
    return {"sent": ok, "subscribers": await repo.subscriber_count()}


@app.post("/api/schedule/run-now", status_code=202)
async def schedule_run_now():
    if scheduler.running:
        raise HTTPException(status_code=409, detail="자동 분석 배치가 이미 진행 중입니다.")
    asyncio.create_task(scheduler.run_batch(source="manual"))
    return {"status": "started"}


@app.get("/api/scorecard")
async def scorecard():
    """위원회 성적표 — 결정 시점 가격 대비 현재 수익률과 방향 적중 여부."""
    runs = await repo.list_runs(limit=100)
    decided = [r for r in runs if r["grade"] and r["priceAtRun"] and r["status"] == "finished"]
    symbols = sorted({r["symbol"] for r in decided})
    quotes = {q["symbol"]: q for q in await market_feed.quotes(symbols)}

    entries = []
    for run in decided:
        quote = quotes.get(run["symbol"])
        current = quote["price"] if quote else None
        return_pct = round((current - run["priceAtRun"]) / run["priceAtRun"] * 100, 2) if current else None
        if run["grade"] in ("BUY", "OVERWEIGHT"):
            direction = "up"
        elif run["grade"] in ("SELL", "UNDERWEIGHT"):
            direction = "down"
        else:
            direction = None
        hit = None
        if direction is not None and return_pct is not None:
            hit = return_pct > 0 if direction == "up" else return_pct < 0
        entries.append({
            **run,
            "name": (quote or {}).get("name") or run["companyName"] or run["symbol"],
            "currentPrice": current,
            "returnPct": return_pct,
            "hit": hit,
        })

    directional = [e for e in entries if e["hit"] is not None]
    returns = [e["returnPct"] for e in entries if e["returnPct"] is not None]
    stats = {
        "totalDecisions": len(entries),
        "directionalCalls": len(directional),
        "hits": sum(1 for e in directional if e["hit"]),
        "hitRate": round(sum(1 for e in directional if e["hit"]) / len(directional) * 100, 1) if directional else None,
        "avgReturnPct": round(sum(returns) / len(returns), 2) if returns else None,
    }
    return {"entries": entries, "stats": stats}


@app.get("/api/rankings")
async def rankings(kind: str = "amount", duration: str = "realtime"):
    return {"kind": kind, "items": await market_feed.rankings(kind, duration)}


@app.get("/api/market/{symbol}")
async def market_snapshot(symbol: str, market: str = "KOSPI", name: str = ""):
    return await market_feed.snapshot(symbol, market, name)


@app.get("/api/broker/holdings")
async def holdings():
    if settings.trading_mode == "paper":
        return {"mode": "paper", "holdings": [], "message": "모의투자 모드입니다."}
    try:
        return await toss.holdings()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/broker/orders")
async def place_order(order: OrderRequest):
    # MARKET 주문은 가격이 없으므로 현재가로 주문금액을 평가한다.
    last_price = None
    if order.price is None:
        quotes = await market_feed.quotes([order.symbol])
        last_price = quotes[0]["price"] if quotes else None
    result = risk.check_order(order, last_price)
    if not result.approved:
        raise HTTPException(status_code=422, detail=result.model_dump())
    if settings.trading_mode == "paper":
        return {"mode": "paper", "status": "SIMULATED", "risk": result.model_dump(), "order": order.model_dump(exclude={"approval_token"})}
    try:
        return await toss.place_order(order)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


# 빌드된 대시보드 정적 서빙 (맥미니 단일 프로세스 배포용).
# API 라우트가 먼저 매칭되므로 /api/* 는 영향 없다.
_DIST = Path(__file__).resolve().parent.parent / "dashboard" / "dist"
if _DIST.exists():
    app.mount("/", StaticFiles(directory=_DIST, html=True), name="dashboard")
