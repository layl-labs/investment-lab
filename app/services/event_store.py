import asyncio
from collections import defaultdict

from app.domain import DebateEvent
from app.services import repo


class EventStore:
    """라이브 pubsub(SSE)은 인메모리, 기록은 DB에 영속화한다."""

    def __init__(self) -> None:
        self._events: dict[str, list[DebateEvent]] = defaultdict(list)
        self._subscribers: dict[str, set[asyncio.Queue[DebateEvent]]] = defaultdict(set)

    async def publish(self, event: DebateEvent) -> None:
        self._events[event.run_id].append(event)
        try:
            await repo.save_event(event)
        except Exception:
            pass  # DB 기록 실패가 라이브 스트림을 막으면 안 된다
        for queue in tuple(self._subscribers[event.run_id]):
            await queue.put(event)

    def history(self, run_id: str) -> list[DebateEvent]:
        return list(self._events.get(run_id, []))

    async def subscribe(self, run_id: str):
        queue: asyncio.Queue[DebateEvent] = asyncio.Queue()
        self._subscribers[run_id].add(queue)
        try:
            for event in self.history(run_id):
                yield event
            while True:
                yield await queue.get()
        finally:
            self._subscribers[run_id].discard(queue)


event_store = EventStore()
