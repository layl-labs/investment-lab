import asyncio
import json
from uuid import uuid4

from app.config import Settings
from app.domain import AnalyzeRequest, DebateEvent, EventType
from app.services import repo
from app.services.event_store import EventStore
from app.services.korea_data import KoreaMarketData
from app.services.openai_llm import OpenAILLM

# Responses API는 reasoning 토큰도 max_output_tokens에 포함하므로
# 답변 분량(~700토큰)에 reasoning 여유분을 더해 잡는다. 700으로 잡았을 땐
# 롤 절반이 캡에 걸려 중간에 잘렸다.
EFFORT_TOKENS = {"low": 1500, "medium": 2500, "high": 4000}


def _snapshot_price(snapshot: dict) -> float | None:
    """토스 현재가 응답에서 기준가 추출 (성적표용)."""
    try:
        rows = snapshot.get("current_price", {}).get("result") or []
        return float(rows[0]["lastPrice"])
    except (KeyError, IndexError, TypeError, ValueError):
        return None


class DebateRunner:
    """Dashboard-ready event adapter. Replace the demo bodies with TradingAgents graph callbacks."""

    def __init__(self, store: EventStore, settings: Settings, llm: OpenAILLM, market_data: KoreaMarketData) -> None:
        self.store = store
        self.settings = settings
        self.llm = llm
        self.market_data = market_data

    async def start(self, request: AnalyzeRequest) -> str:
        """대시보드용 — 백그라운드로 실행하고 즉시 run_id 반환."""
        run_id = str(uuid4())
        await repo.create_run(run_id, request.symbol, request.company_name, request.market, None)
        asyncio.create_task(self._run(run_id, request))
        return run_id

    async def execute(self, request: AnalyzeRequest) -> str:
        """스케줄러용 — 완료까지 기다린다 (배치 순차 실행)."""
        run_id = str(uuid4())
        await repo.create_run(run_id, request.symbol, request.company_name, request.market, None)
        await self._run(run_id, request)
        return run_id

    async def _emit(self, run_id: str, event_type: EventType, agent: str | None, phase: str, content: str, **metadata) -> None:
        await self.store.publish(DebateEvent(
            run_id=run_id, type=event_type, agent=agent, phase=phase,
            content=content, metadata=metadata,
        ))
        await asyncio.sleep(0.35)

    async def _run(self, run_id: str, req: AnalyzeRequest) -> None:
        label = req.company_name or req.symbol
        await self._emit(run_id, EventType.RUN_STARTED, None, "system", f"{label} 한국시장 분석을 시작합니다.", quick_model=self.settings.quick_model, deep_model=self.settings.deep_model)
        try:
            snapshot = await self.market_data.snapshot(req.symbol, req.market)
            price = _snapshot_price(snapshot)
            if price is not None:
                await repo.set_run_price(run_id, price)

            # 위원회 연속성 — 직전 결정을 전 위원의 컨텍스트에 포함
            previous = await repo.latest_decision(req.symbol, exclude_run_id=run_id)
            if previous:
                prev_price = f", 기준가 {round(previous['priceAtRun']):,}원" if previous.get("priceAtRun") else ""
                prev_block = (
                    f"\n\n[직전 위원회 결정 · {previous['createdAt'][:10]}{prev_price}]\n"
                    f"등급: {previous['grade']}\n{previous['content'][:600]}"
                )
            else:
                prev_block = ""
            await self._emit(run_id, EventType.TOOL_CALL, "시장 분석가", "data", "토스증권 현재가·120일 일봉·시장 수급과 DART 공시·재무를 조회했습니다.", source="toss+dart", datasets=list(snapshot))
            transcript: list[str] = []
            # (agent, phase, duty, deep, effort)
            # 모델 배치: 전 턴 quick(luna) + effort 차등, 최종 결정만 deep(terra)/high.
            # 요약·정리 턴은 low, 논거 구성은 medium, 종합 판단은 high.
            # 분석가 4명은 서로의 발언에 의존하지 않으므로 병렬 실행한다.
            analyst_roles = [
                ("시장 분석가", "analysis", "가격, 거래대금, 변동성과 시장 상태만 분석하라.", False, "low"),
                ("공시 분석가", "analysis", "제공된 자료만 사용해 공시와 재무 관점의 확인 필요사항을 정리하라. 없는 DART 자료는 없다고 명시하라.", False, "low"),
                ("수급 분석가", "analysis", "외국인·기관·개인 수급 관점에서 확인 가능한 사실과 부족한 데이터를 구분하라.", False, "low"),
                ("뉴스 분석가", "analysis", "뉴스·거시 촉매를 평가하되 제공되지 않은 기사나 사실을 만들지 마라.", False, "low"),
            ]
            committee_roles = [
                ("강세 연구원", "research_debate", "앞선 분석을 인용해 가장 강한 매수 논거와 촉매, 반증 조건을 제시하라.", False, "medium"),
                ("약세 연구원", "research_debate", "강세 논리를 구체적으로 반박하고 하방 위험과 회피 조건을 제시하라.", False, "medium"),
                ("리서치 매니저", "research_decision", "양측 근거를 검증해 잠정 등급과 핵심 불확실성을 결정하라.", False, "high"),
                ("트레이더", "trade_plan", "주문하지 말고 진입 조건, 무효화 조건, 보유기간, 최대 비중의 거래 계획만 작성하라.", False, "medium"),
                ("보수적 리스크", "risk_debate", "손실 회피 관점에서 거래 계획을 비판하라.", False, "low"),
                ("중립 리스크", "risk_debate", "위험 대비 기대수익과 포트폴리오 영향을 균형 있게 평가하라.", False, "low"),
                ("공격적 리스크", "risk_debate", "상승 기회를 놓치는 위험을 평가하되 손실 한도를 준수하라.", False, "low"),
                ("포트폴리오 매니저", "final_decision", "최종 등급을 BUY, OVERWEIGHT, HOLD, UNDERWEIGHT, SELL 중 하나로 첫 줄에 쓰고 근거, 신뢰도, 최대 비중, 무효화 조건을 제시하라. 직전 위원회 결정이 있으면 등급 유지·변경 사유와 이전 무효화 조건 도달 여부를 반드시 언급하라. 주문은 실행하지 마라.", True, "high"),
            ]
            candle_result = snapshot.get("daily_candles", {}).get("result", {})
            data_views = {
                "시장 분석가": {
                    "current_price": snapshot.get("current_price"),
                    "stock_info": snapshot.get("stock_info"),
                    "daily_candles_latest_60": candle_result.get("candles", [])[:60],
                },
                "공시 분석가": {"dart": snapshot.get("dart")},
                "수급 분석가": {
                    "current_price": snapshot.get("current_price"),
                    "market_investor_trading": snapshot.get("market_investor_trading"),
                },
                "뉴스 분석가": {
                    "stock_info": snapshot.get("stock_info"),
                    "recent_dart_filings": snapshot.get("dart", {}).get("recent_filings", [])[:10],
                },
            }
            manager_view = {
                "current_price": snapshot.get("current_price"),
                "financials": snapshot.get("dart", {}).get("financials"),
                "portfolio_holdings": snapshot.get("portfolio_holdings"),
            }
            async def speak(agent: str, duty: str, deep: bool, effort: str, context: str) -> tuple[str, dict]:
                role_data = data_views.get(agent, manager_view)
                base = json.dumps(role_data, ensure_ascii=False)[:24000]
                return await self.llm.respond(
                    model=self.settings.deep_model if deep else self.settings.quick_model,
                    instructions=(
                        f"당신은 한국 주식 투자위원회의 {agent}다. 한국어로 간결하고 전문적으로 답하라. "
                        "제공된 데이터와 앞선 발언만 근거로 사용하고 숫자나 공시를 추측하지 마라. " + duty
                    ),
                    input_text=f"종목: {label} ({req.symbol}, {req.market})\n시장 데이터: {base}{prev_block}\n\n앞선 위원회 발언:\n{context or '없음'}",
                    web_search=agent == "뉴스 분석가",
                    effort=effort,
                    max_output_tokens=EFFORT_TOKENS.get(effort, 2000),
                )

            # 분석가는 병렬 실행 (서로의 발언은 보지 않는다 — 각자 자기 데이터만 분석)
            analyst_outputs = await asyncio.gather(*(
                speak(agent, duty, deep, effort, "") for agent, _, duty, deep, effort in analyst_roles
            ))
            for (agent, phase, *_), (content, usage) in zip(analyst_roles, analyst_outputs):
                transcript.append(f"[{agent}]\n{content}")
                await self._emit(run_id, EventType.AGENT_MESSAGE, agent, phase, content, **usage)

            # 위원회는 앞선 발언을 이어받는 토론이라 순차 실행
            for agent, phase, duty, deep, effort in committee_roles:
                context = "\n\n".join(transcript[-8:])
                content, usage = await speak(agent, duty, deep, effort, context)
                transcript.append(f"[{agent}]\n{content}")
                event_type = EventType.DECISION if agent == "포트폴리오 매니저" else EventType.AGENT_MESSAGE
                if event_type == EventType.DECISION:
                    await repo.record_decision(run_id, content)
                await self._emit(run_id, event_type, agent, phase, content, **usage)
            await self._emit(run_id, EventType.RUN_FINISHED, None, "system", "실제 LLM 투자위원회 분석이 완료되었습니다.")
            await repo.finish_run(run_id, "finished")
        except Exception as exc:
            await self._emit(run_id, EventType.ERROR, None, "system", f"분석 실패: {type(exc).__name__}: {exc}")
            await repo.finish_run(run_id, "error")
