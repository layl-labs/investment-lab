"""자동 분석 스케줄러 — 평일 지정 시각(KST)에 워치리스트 전 종목 위원회를 순차 실행하고
결과 요약(등급 변화 표시)을 텔레그램으로 보낸다."""

import asyncio
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from app.config import Settings
from app.domain import AnalyzeRequest
from app.services import repo
from app.services.debate import DebateRunner
from app.services.notify import TelegramNotifier

KST = ZoneInfo("Asia/Seoul")

GRADE_EMOJI = {"BUY": "🔴", "OVERWEIGHT": "🟠", "HOLD": "🟡", "UNDERWEIGHT": "🔵", "SELL": "🟦"}


class AutoAnalysisScheduler:
    def __init__(self, settings: Settings, runner: DebateRunner, notifier: TelegramNotifier) -> None:
        self.settings = settings
        self.runner = runner
        self.notifier = notifier
        self.running = False
        self.last_batch: list[dict[str, Any]] | None = None
        self.last_batch_at: str | None = None
        self.last_notify_ok: bool | None = None
        self._task: asyncio.Task | None = None

    def start(self) -> None:
        self._task = asyncio.create_task(self._loop())

    def stop(self) -> None:
        if self._task:
            self._task.cancel()

    def next_run_at(self) -> datetime:
        now = datetime.now(KST)
        target = now.replace(
            hour=self.settings.auto_analysis_hour,
            minute=self.settings.auto_analysis_minute,
            second=0, microsecond=0,
        )
        if target <= now:
            target += timedelta(days=1)
        while target.weekday() >= 5:  # 주말(KRX 휴장) 건너뛰기
            target += timedelta(days=1)
        return target

    async def _loop(self) -> None:
        while True:
            wait = (self.next_run_at() - datetime.now(KST)).total_seconds()
            await asyncio.sleep(max(1.0, wait))
            if self.settings.auto_analysis_enabled and not self.running:
                try:
                    await self.run_batch(source="scheduled")
                except Exception:
                    pass
            await asyncio.sleep(61)  # 같은 분에 중복 발화 방지

    async def run_batch(self, source: str = "manual") -> list[dict[str, Any]]:
        if self.running:
            raise RuntimeError("자동 분석 배치가 이미 진행 중입니다.")
        self.running = True
        results: list[dict[str, Any]] = []
        try:
            items = await repo.watchlist_all()
            for item in items:
                previous = (await repo.latest_grades([item["symbol"]])).get(item["symbol"])
                run_id = await self.runner.execute(AnalyzeRequest(
                    symbol=item["symbol"], company_name=item["name"], market=item["market"],
                ))
                runs = await repo.list_runs(item["symbol"], limit=1)
                latest = runs[0] if runs else {}
                results.append({
                    "symbol": item["symbol"],
                    "name": item["name"],
                    "runId": run_id,
                    "grade": latest.get("grade"),
                    "prevGrade": previous["grade"] if previous else None,
                    "priceAtRun": latest.get("priceAtRun"),
                    "status": latest.get("status"),
                })
        finally:
            self.running = False
        self.last_batch = results
        self.last_batch_at = datetime.now(KST).isoformat()
        if results:
            await self._notify(results, source)
        return results

    async def _notify(self, results: list[dict[str, Any]], source: str) -> None:
        title = "🦦 <b>AI리더 투자연구소 투자위원회</b>"
        subtitle = "정기 분석 결과" if source == "scheduled" else "수동 배치 결과"
        lines = [title, f"<i>{subtitle} · {datetime.now(KST).strftime('%m/%d %H:%M')}</i>", ""]
        for row in results:
            grade = row["grade"] or ("오류" if row["status"] == "error" else "—")
            emoji = GRADE_EMOJI.get(grade, "⚪")
            price = f" · {round(row['priceAtRun']):,}원" if row.get("priceAtRun") else ""
            if row["prevGrade"] and row["grade"] and row["prevGrade"] != row["grade"]:
                lines.append(f"{emoji} <b>{row['name']}</b>: {row['prevGrade']} → <b>{grade}</b> ⚡{price}")
            elif not row["prevGrade"] and row["grade"]:
                lines.append(f"{emoji} <b>{row['name']}</b>: <b>{grade}</b> (첫 분석){price}")
            else:
                lines.append(f"{emoji} {row['name']}: {grade}{price}")
        lines += ["", self.settings.dashboard_url]
        self.last_notify_ok = await self.notifier.send("\n".join(lines))
