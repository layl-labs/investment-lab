import asyncio
from typing import Any

import httpx

from app.config import Settings

_RETRY_STATUS = {429, 500, 502, 503, 504}


class OpenAILLM:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._http: httpx.AsyncClient | None = None

    @property
    def configured(self) -> bool:
        return bool(self.settings.openai_api_key)

    def _client(self) -> httpx.AsyncClient:
        if self._http is None or self._http.is_closed:
            self._http = httpx.AsyncClient(
                base_url="https://api.openai.com/v1",
                headers={"Authorization": f"Bearer {self.settings.openai_api_key}"},
                timeout=120,
            )
        return self._http

    async def aclose(self) -> None:
        if self._http and not self._http.is_closed:
            await self._http.aclose()

    async def respond(
        self, *, model: str, instructions: str, input_text: str,
        web_search: bool = False, effort: str | None = None,
        max_output_tokens: int = 2000,
    ) -> tuple[str, dict[str, Any]]:
        if not self.configured:
            raise RuntimeError("OPENAI_API_KEY가 필요합니다.")
        payload = {
            "model": model,
            "instructions": instructions,
            "input": input_text,
            "reasoning": {"effort": effort or self.settings.openai_reasoning_effort},
            # reasoning 토큰도 이 캡에 포함되므로 보이는 답변 분량보다 여유 있게 잡아야 한다.
            "max_output_tokens": max_output_tokens,
        }
        if web_search:
            payload["tools"] = [{"type": "web_search"}]
        for attempt in (0, 1, 2):
            response = await self._client().post("/responses", json=payload)
            if response.status_code in _RETRY_STATUS and attempt < 2:
                await asyncio.sleep(2 * (attempt + 1))
                continue
            break
        response.raise_for_status()
        data = response.json()
        text = data.get("output_text", "")
        if not text:
            chunks = []
            for item in data.get("output", []):
                for content in item.get("content", []):
                    if content.get("type") == "output_text":
                        chunks.append(content.get("text", ""))
            text = "\n".join(chunks)
        usage = data.get("usage", {})
        return text.strip(), {
            "model": data.get("model", model),
            "effort": effort or self.settings.openai_reasoning_effort,
            "input_tokens": usage.get("input_tokens", 0),
            "output_tokens": usage.get("output_tokens", 0),
            "status": data.get("status", ""),
        }
