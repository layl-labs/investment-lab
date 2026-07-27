"""대시보드용 정규화 시세 피드.

토스증권 API가 설정되어 있으면 실데이터를 정규화해 내려주고,
미설정이거나 호출이 실패하면 심볼 기반 결정적 데모 데이터로 폴백한다.
프론트엔드는 이 모듈이 내려주는 스키마 하나만 알면 된다.

토스 응답 실측 스키마:
  candles  -> result.candles[] {timestamp, openPrice, highPrice, lowPrice, closePrice, volume}  (최신순, 문자열)
  prices   -> result[] {symbol, timestamp, lastPrice}
  investor -> result.records[] {date, individual|foreigner|institution: {buyAmount, sellAmount}}
  stocks   -> result[] {symbol, name, market, ...}
"""

import asyncio
import random
import time
from datetime import date, timedelta
from typing import Any

from app.services.dart import DartClient
from app.services.toss import TossInvestClient

CACHE_TTL = 30.0
EOK = 100_000_000  # 1억원

KOSPI_NAMES: dict[str, tuple[str, int]] = {
    "005930": ("삼성전자", 79400),
    "000660": ("SK하이닉스", 243500),
    "373220": ("LG에너지솔루션", 412000),
    "207940": ("삼성바이오로직스", 1043000),
    "005380": ("현대차", 268500),
    "035420": ("NAVER", 231000),
    "105560": ("KB금융", 98700),
    "051910": ("LG화학", 342500),
    "035720": ("카카오", 51800),
    "005490": ("POSCO홀딩스", 331000),
}
TICKER_SYMBOLS = ["005930", "000660", "373220", "005380", "035420", "105560", "035720"]

RANKING_TYPES = {
    "amount": "MARKET_TRADING_AMOUNT",
    "volume": "MARKET_TRADING_VOLUME",
    "gainers": "TOP_GAINERS",
    "losers": "TOP_LOSERS",
    "toss": "TOSS_SECURITIES_TRADING_AMOUNT",
}

DEMO_FILINGS = [
    "분기보고서 (2026.03)",
    "주요사항보고서(자기주식취득결정)",
    "공정공시 (연결기준 잠정 영업실적)",
    "임원ㆍ주요주주특정증권등소유상황보고서",
    "기업설명회(IR) 개최 (안내공시)",
]


# ---------- 데모 데이터 ----------

def _demo_profile(symbol: str) -> tuple[str, int]:
    if symbol in KOSPI_NAMES:
        return KOSPI_NAMES[symbol]
    rng = random.Random(f"profile:{symbol}")
    return (f"종목 {symbol}", rng.randrange(8, 320) * 500)


def _demo_candles(symbol: str, count: int = 120) -> list[dict[str, Any]]:
    _, base = _demo_profile(symbol)
    rng = random.Random(f"candles:{symbol}:{date.today().isoformat()}")
    days: list[date] = []
    cursor = date.today()
    while len(days) < count:
        if cursor.weekday() < 5:
            days.append(cursor)
        cursor -= timedelta(days=1)
    days.reverse()

    candles = []
    close = base * rng.uniform(0.78, 0.94)
    for day in days:
        drift = rng.gauss(0.0009, 0.018)
        open_ = close
        close = max(base * 0.4, open_ * (1 + drift))
        high = max(open_, close) * (1 + abs(rng.gauss(0, 0.006)))
        low = min(open_, close) * (1 - abs(rng.gauss(0, 0.006)))
        candles.append({
            "date": day.isoformat(),
            "open": round(open_ / 10) * 10,
            "high": round(high / 10) * 10,
            "low": round(low / 10) * 10,
            "close": round(close / 10) * 10,
            "volume": int(abs(rng.gauss(1.0, 0.5)) * 9_000_000) + 400_000,
        })
    # 마지막 종가를 프로필 기준가 근처로 수렴시켜 이름과 가격이 어긋나 보이지 않게 한다.
    scale = base / candles[-1]["close"]
    for candle in candles:
        for key in ("open", "high", "low", "close"):
            candle[key] = round(candle[key] * scale / 10) * 10
    return candles


def _price_from_candles(candles: list[dict[str, Any]], current: float) -> dict[str, Any]:
    last = candles[-1]
    prev_close = candles[-2]["close"] if last["date"] == date.today().isoformat() and len(candles) > 1 else last["close"]
    change = current - prev_close
    return {
        "current": current,
        "prevClose": prev_close,
        "open": last["open"],
        "high": max(last["high"], current),
        "low": min(last["low"], current),
        "change": change,
        "changeRate": round(change / prev_close * 100, 2) if prev_close else 0.0,
        "volume": last["volume"],
    }


def _demo_price(symbol: str) -> dict[str, Any]:
    candles = _demo_candles(symbol)
    # 장중 느낌을 위해 30초 버킷 단위로 흔들리는 결정적 지터.
    bucket = int(time.time() // 30)
    rng = random.Random(f"tick:{symbol}:{bucket}")
    current = round(candles[-1]["close"] * (1 + rng.gauss(0, 0.0035)) / 10) * 10
    return _price_from_candles(candles, current)


def _demo_investors(symbol: str, count: int = 20) -> list[dict[str, Any]]:
    rng = random.Random(f"investors:{symbol}:{date.today().isoformat()}")
    days = [c["date"] for c in _demo_candles(symbol, count)]
    rows = []
    for day in days:
        foreign = int(rng.gauss(0, 420))
        institution = int(rng.gauss(0, 260))
        rows.append({
            "date": day,
            "foreign": foreign,
            "institution": institution,
            "individual": -(foreign + institution) + int(rng.gauss(0, 60)),
        })
    return rows


def _demo_filings(symbol: str) -> list[dict[str, Any]]:
    rng = random.Random(f"filings:{symbol}:{date.today().isoformat()}")
    rows = []
    cursor = date.today()
    for title in DEMO_FILINGS:
        cursor -= timedelta(days=rng.randrange(2, 11))
        rows.append({"title": title, "date": cursor.isoformat(), "filer": _demo_profile(symbol)[0]})
    return rows


# ---------- 토스 정규화 ----------

def _normalize_candles(payload: dict[str, Any]) -> list[dict[str, Any]]:
    rows = payload.get("result", {}).get("candles") or []
    candles = [{
        "date": str(row["timestamp"])[:10],
        "open": float(row["openPrice"]),
        "high": float(row["highPrice"]),
        "low": float(row["lowPrice"]),
        "close": float(row["closePrice"]),
        "volume": float(row.get("volume") or 0),
    } for row in rows]
    if not candles:
        raise ValueError("빈 캔들 응답")
    return sorted(candles, key=lambda c: c["date"])


def _normalize_investors(payload: dict[str, Any]) -> list[dict[str, Any]]:
    records = payload.get("result", {}).get("records") or []
    rows = []
    for record in records:
        def net(group: str) -> int:
            data = record.get(group) or {}
            return round((float(data.get("buyAmount") or 0) - float(data.get("sellAmount") or 0)) / EOK)
        rows.append({
            "date": str(record["date"])[:10],
            "foreign": net("foreigner"),
            "institution": net("institution"),
            "individual": net("individual"),
        })
    if not rows:
        raise ValueError("빈 수급 응답")
    return sorted(rows, key=lambda r: r["date"])


def _last_prices(payload: dict[str, Any]) -> dict[str, float]:
    return {row["symbol"]: float(row["lastPrice"]) for row in payload.get("result") or []}


class MarketFeed:
    def __init__(self, toss: TossInvestClient, dart: DartClient) -> None:
        self.toss = toss
        self.dart = dart
        self._cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._names: dict[str, str] = {}

    async def _resolve_names(self, symbols: list[str]) -> dict[str, str]:
        missing = [s for s in symbols if s not in self._names]
        if missing:
            payload = await self.toss.get_stocks(missing)
            for row in payload.get("result") or []:
                self._names[row["symbol"]] = row.get("name") or row["symbol"]
        return self._names

    async def _toss_ticker(self, symbols: list[str], prices: dict[str, float]) -> list[dict[str, Any]]:
        names = await self._resolve_names(symbols)
        candle_payloads = await asyncio.gather(
            *(self.toss.get_candles(s, count=2) for s in symbols), return_exceptions=True
        )
        ticker = []
        for symbol, payload in zip(symbols, candle_payloads):
            current = prices.get(symbol)
            if current is None or isinstance(payload, BaseException):
                continue
            candles = _normalize_candles(payload)
            price = _price_from_candles(candles, current)
            ticker.append({"symbol": symbol, "name": names.get(symbol, symbol),
                           "price": current, "changeRate": price["changeRate"]})
        if not ticker:
            raise ValueError("티커 구성 실패")
        return ticker

    async def _toss_snapshot(self, symbol: str, market: str) -> dict[str, Any]:
        watch = [symbol] + [s for s in TICKER_SYMBOLS if s != symbol]
        candles_payload, prices_payload, names = await asyncio.gather(
            self.toss.get_candles(symbol),
            self.toss.get_prices(watch),
            self._resolve_names(watch),
        )
        candles = _normalize_candles(candles_payload)
        prices = _last_prices(prices_payload)
        price = _price_from_candles(candles, prices[symbol])

        try:
            investors = _normalize_investors(await self.toss.get_investor_trading(market))
        except Exception:
            investors = _demo_investors(symbol)

        try:
            ticker = await self._toss_ticker(watch, prices)
        except Exception:
            ticker = [{"symbol": symbol, "name": names.get(symbol, symbol),
                       "price": price["current"], "changeRate": price["changeRate"]}]

        return {
            "source": "toss",
            "name": names.get(symbol, symbol),
            "price": price,
            "candles": candles[-120:],
            "investors": investors[-20:],
            "ticker": ticker,
        }

    def _demo_snapshot(self, symbol: str, name: str) -> dict[str, Any]:
        display_name = name or _demo_profile(symbol)[0]
        price = _demo_price(symbol)
        ticker = [{"symbol": symbol, "name": display_name,
                   "price": price["current"], "changeRate": price["changeRate"]}]
        for tick_symbol in TICKER_SYMBOLS:
            if tick_symbol == symbol:
                continue
            tick_price = _demo_price(tick_symbol)
            ticker.append({"symbol": tick_symbol, "name": _demo_profile(tick_symbol)[0],
                           "price": tick_price["current"], "changeRate": tick_price["changeRate"]})
        return {
            "source": "demo",
            "name": display_name,
            "price": price,
            "candles": _demo_candles(symbol),
            "investors": _demo_investors(symbol),
            "ticker": ticker,
        }

    async def rankings(self, kind: str = "amount", duration: str = "realtime", limit: int = 15) -> list[dict[str, Any]]:
        """오늘의 시장 랭킹 (60초 캐시). kind: amount|volume|gainers|losers|toss"""
        ranking_type = RANKING_TYPES.get(kind, RANKING_TYPES["amount"])
        if kind in ("gainers", "losers") and duration == "realtime":
            duration = "1d"  # 등락률 랭킹은 realtime 미지원
        key = f"rankings:{ranking_type}:{duration}"
        cached = self._cache.get(key)
        if cached and time.time() - cached[0] < 60:
            return cached[1][:limit]

        result: list[dict[str, Any]] = []
        if self.toss.configured:
            try:
                payload = await self.toss.get_rankings(ranking_type, duration)
                rows = (payload.get("result") or {}).get("rankings") or []
                names = await self._resolve_names([row["symbol"] for row in rows[:limit]])
                for row in rows[:limit]:
                    price = row.get("price") or {}
                    last = float(price.get("lastPrice") or 0)
                    base = float(price.get("basePrice") or 0)
                    rate = price.get("changeRate")
                    change_pct = round(float(rate) * 100, 2) if rate is not None else (
                        round((last - base) / base * 100, 2) if base else 0.0
                    )
                    result.append({
                        "rank": row.get("rank"),
                        "symbol": row["symbol"],
                        "name": names.get(row["symbol"], row["symbol"]),
                        "price": last,
                        "changeRate": change_pct,
                        "tradingAmount": float(row.get("tradingAmount") or 0),
                        "tradingVolume": float(row.get("tradingVolume") or 0),
                    })
            except Exception:
                result = []
        if not result:
            # 데모: 주요 종목을 순위처럼
            rng = random.Random(f"rankings:{kind}:{int(time.time() // 60)}")
            for i, symbol in enumerate(TICKER_SYMBOLS, start=1):
                price = _demo_price(symbol)
                result.append({
                    "rank": i, "symbol": symbol, "name": _demo_profile(symbol)[0],
                    "price": price["current"], "changeRate": price["changeRate"],
                    "tradingAmount": abs(rng.gauss(4, 2)) * 1e11,
                    "tradingVolume": abs(rng.gauss(5, 3)) * 1e6,
                })
        self._cache[key] = (time.time(), result)
        return result[:limit]

    async def resolve_name(self, symbol: str) -> str:
        if self.toss.configured:
            try:
                names = await self._resolve_names([symbol])
                if symbol in names:
                    return names[symbol]
            except Exception:
                pass
        return _demo_profile(symbol)[0]

    async def quotes(self, symbols: list[str]) -> list[dict[str, Any]]:
        """워치리스트 보드용 배치 시세 (30초 캐시)."""
        if not symbols:
            return []
        key = "quotes:" + ",".join(sorted(symbols))
        cached = self._cache.get(key)
        if cached and time.time() - cached[0] < CACHE_TTL:
            return cached[1]

        result: list[dict[str, Any]] = []
        if self.toss.configured:
            try:
                prices = _last_prices(await self.toss.get_prices(symbols))
                result = await self._toss_ticker(symbols, prices)
            except Exception:
                result = []
        if not result:
            for symbol in symbols:
                price = _demo_price(symbol)
                result.append({"symbol": symbol, "name": _demo_profile(symbol)[0],
                               "price": price["current"], "changeRate": price["changeRate"]})
        self._cache[key] = (time.time(), result)
        return result

    async def snapshot(self, symbol: str, market: str, name: str = "") -> dict[str, Any]:
        key = f"{symbol}:{market}"
        cached = self._cache.get(key)
        if cached and time.time() - cached[0] < CACHE_TTL:
            return cached[1]

        result: dict[str, Any] = {"symbol": symbol, "market": market}
        if self.toss.configured:
            try:
                result.update(await self._toss_snapshot(symbol, market))
            except Exception as exc:
                result["toss_error"] = f"{type(exc).__name__}: {exc}"
        if "price" not in result:
            result.update(self._demo_snapshot(symbol, name))

        filings, filings_source = _demo_filings(symbol), "demo"
        if self.dart.configured:
            try:
                rows = await self.dart.recent_filings(symbol)
                if rows:
                    filings = [{
                        "title": row.get("report_nm", ""),
                        "date": "-".join(filter(None, (row.get("rcept_dt", "")[:4], row.get("rcept_dt", "")[4:6], row.get("rcept_dt", "")[6:8]))),
                        "filer": row.get("flr_nm", ""),
                    } for row in rows]
                    filings_source = "dart"
            except Exception:
                pass
        result["filings"] = filings
        result["filingsSource"] = filings_source

        self._cache[key] = (time.time(), result)
        return result
