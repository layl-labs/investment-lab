"""텔레그램 알림 — 자동 구독 방식.

봇에게 메시지를 보낸 사람은 누구든 구독자로 등록되고(getUpdates 폴링),
리포트는 .env의 TELEGRAM_CHAT_IDS + DB 구독자 전원에게 발송된다.
토큰 미설정 시 전부 조용히 no-op.
"""

import asyncio
from typing import Any

import httpx

from app.config import Settings
from app.services import repo

WELCOME = "🦦 <b>AI리더 투자연구소 투자위원회</b>\n리포트 구독이 시작됐습니다!\n매 영업일 장 마감 후 위원회 결과를 보내드립니다."


class TelegramNotifier:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._offset = 0  # getUpdates 중복 처리 방지 (재시작 시 DB upsert가 멱등이라 안전)
        self._sync_lock = asyncio.Lock()  # 동시 getUpdates는 텔레그램이 409로 거부한다

    @property
    def configured(self) -> bool:
        return bool(self.settings.telegram_bot_token)

    async def _api(self, method: str, **payload: Any) -> dict[str, Any] | None:
        if not self.configured:
            return None
        url = f"https://api.telegram.org/bot{self.settings.telegram_bot_token}/{method}"
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.post(url, json=payload)
            return response.json()
        except Exception:
            return None

    async def sync_subscribers(self) -> int:
        """봇에게 새로 말 건 사람을 구독자로 등록하고 환영 메시지를 보낸다."""
        async with self._sync_lock:
            return await self._sync_subscribers_locked()

    async def _sync_subscribers_locked(self) -> int:
        data = await self._api("getUpdates", offset=self._offset + 1)
        if not data or not data.get("ok"):
            return 0
        new_count = 0
        for update in data.get("result", []):
            self._offset = max(self._offset, update.get("update_id", 0))
            message = update.get("message") or update.get("edited_message") or {}
            chat = message.get("chat") or {}
            chat_id = chat.get("id")
            if chat_id is None:
                continue
            name = chat.get("first_name") or chat.get("title") or chat.get("username") or ""
            if await repo.subscriber_add(str(chat_id), name):
                new_count += 1
                await self._api("sendMessage", chat_id=chat_id, text=WELCOME,
                                parse_mode="HTML", disable_web_page_preview=True)
        return new_count

    async def _targets(self) -> list[str]:
        env_ids = [c.strip() for c in self.settings.telegram_chat_ids.split(",") if c.strip()]
        db_ids = await repo.subscribers_all()
        return list(dict.fromkeys(env_ids + db_ids))  # 중복 제거, 순서 유지

    async def send(self, text: str) -> bool:
        if not self.configured:
            return False
        try:
            await self.sync_subscribers()  # 발송 직전 신규 구독자 반영
        except Exception:
            pass
        sent = False
        for chat_id in await self._targets():
            for attempt in (0, 1):  # 일시 장애 대비 1회 재시도
                data = await self._api("sendMessage", chat_id=chat_id, text=text,
                                       parse_mode="HTML", disable_web_page_preview=True)
                if data and data.get("ok"):
                    sent = True
                    break
                await asyncio.sleep(2)
        return sent
