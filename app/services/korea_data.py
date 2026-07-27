from typing import Any

from app.services.dart import DartClient
from app.services.toss import TossInvestClient


class KoreaMarketData:
    def __init__(self, toss: TossInvestClient, dart: DartClient) -> None:
        self.toss = toss
        self.dart = dart

    async def snapshot(self, symbol: str, market: str) -> dict[str, Any]:
        result: dict[str, Any] = {"symbol": symbol, "market": market}
        if not self.toss.configured:
            result["toss_status"] = "토스증권 API 미설정"
        else:
            calls = {
                "stock_info": self.toss.get_stocks([symbol]),
                "current_price": self.toss.get_prices([symbol]),
                "daily_candles": self.toss.get_candles(symbol),
                "market_investor_trading": self.toss.get_investor_trading(market),
                "portfolio_holdings": self.toss.holdings(),
            }
            for name, call in calls.items():
                try:
                    result[name] = await call
                except Exception as exc:
                    result[name] = {"error": f"{type(exc).__name__}: {exc}"}
        try:
            result["dart"] = await self.dart.snapshot(symbol)
        except Exception as exc:
            result["dart"] = {"error": f"{type(exc).__name__}: {exc}"}
        return result
