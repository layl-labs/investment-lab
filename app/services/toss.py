import asyncio
import time
from typing import Any

import httpx

from app.config import Settings
from app.domain import OrderRequest


class TossInvestClient:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._token = ""
        self._token_expires_at = 0.0
        self._token_lock = asyncio.Lock()
        self._resolved_account_seq = settings.toss_account_seq

    @property
    def configured(self) -> bool:
        return bool(self.settings.toss_client_id and self.settings.toss_client_secret)

    async def _access_token(self) -> str:
        # 동시 발급 시 새 토큰이 기존 토큰을 무효화(401)하므로 발급은 직렬화한다.
        async with self._token_lock:
            return await self._access_token_locked()

    async def _access_token_locked(self) -> str:
        if self._token and time.time() < self._token_expires_at - 30:
            return self._token
        if not self.configured:
            raise RuntimeError("TOSS_CLIENT_ID와 TOSS_CLIENT_SECRET이 필요합니다.")
        async with httpx.AsyncClient(base_url=self.settings.toss_base_url, timeout=20) as client:
            response = await client.post(
                "/oauth2/token",
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.settings.toss_client_id,
                    "client_secret": self.settings.toss_client_secret,
                },
            )
            response.raise_for_status()
            payload = response.json()
        self._token = payload["access_token"]
        self._token_expires_at = time.time() + int(payload.get("expires_in", 3600))
        return self._token

    async def _headers(self, account: bool = False) -> dict[str, str]:
        token = await self._access_token()
        headers = {"Authorization": f"Bearer {token}"}
        if account:
            if not self._resolved_account_seq:
                async with httpx.AsyncClient(base_url=self.settings.toss_base_url, timeout=20) as client:
                    response = await client.get(
                        "/api/v1/accounts", headers={"Authorization": f"Bearer {token}"}
                    )
                    response.raise_for_status()
                    accounts = response.json().get("result", [])
                if len(accounts) != 1:
                    raise RuntimeError("계좌가 여러 개입니다. TOSS_ACCOUNT_SEQ를 지정해야 합니다.")
                self._resolved_account_seq = str(accounts[0]["accountSeq"])
            headers["X-Tossinvest-Account"] = self._resolved_account_seq
        return headers

    async def _request(
        self, method: str, path: str, *,
        params: dict[str, Any] | None = None,
        json: dict[str, Any] | None = None,
        account: bool = False,
    ) -> dict[str, Any]:
        # 토스는 새 토큰이 발급되면 기존 토큰을 즉시 무효화한다.
        # 다른 프로세스(CLI, 스크립트)가 같은 자격 증명으로 토큰을 받으면 캐시된
        # 토큰이 죽으므로, 401이면 토큰을 폐기하고 재발급 후 1회 재시도한다.
        for attempt in (0, 1):
            headers = await self._headers(account=account)
            async with httpx.AsyncClient(base_url=self.settings.toss_base_url, timeout=20) as client:
                response = await client.request(method, path, params=params, json=json, headers=headers)
            if response.status_code == 401 and attempt == 0:
                self._token = ""
                continue
            response.raise_for_status()
            return response.json()
        raise RuntimeError("unreachable")

    async def get_stocks(self, symbols: list[str]) -> dict[str, Any]:
        return await self._request("GET", "/api/v1/stocks", params={"symbols": ",".join(symbols)})

    async def get_prices(self, symbols: list[str]) -> dict[str, Any]:
        return await self._request("GET", "/api/v1/prices", params={"symbols": ",".join(symbols)})

    async def get_candles(self, symbol: str, count: int = 120) -> dict[str, Any]:
        return await self._request(
            "GET", "/api/v1/candles",
            params={"symbol": symbol, "interval": "1d", "count": count, "adjusted": "true"},
        )

    async def get_rankings(self, ranking_type: str, duration: str = "realtime") -> dict[str, Any]:
        return await self._request(
            "GET", "/api/v1/rankings",
            params={"type": ranking_type, "marketCountry": "KR", "duration": duration},
        )

    async def get_investor_trading(self, market: str, count: int = 20) -> dict[str, Any]:
        return await self._request(
            "GET", f"/api/v1/market-indicators/{market}/investor-trading",
            params={"interval": "1d", "count": count},
        )

    async def holdings(self) -> dict[str, Any]:
        return await self._request("GET", "/api/v1/holdings", account=True)

    async def place_order(self, order: OrderRequest) -> dict[str, Any]:
        body: dict[str, Any] = {
            "symbol": order.symbol,
            "side": order.side,
            "orderType": order.order_type,
            "quantity": order.quantity,
        }
        if order.price is not None:
            body["price"] = order.price
        return await self._request("POST", "/api/v1/orders", json=body, account=True)
