from app.config import Settings
from app.domain import OrderRequest
from app.services.risk import RiskEngine


def test_rejects_order_over_limit():
    engine = RiskEngine(Settings(max_order_krw=100_000))
    result = engine.check_order(OrderRequest(symbol="005930", side="BUY", quantity=2, price=60_000))
    assert not result.approved


def test_accepts_small_paper_order():
    engine = RiskEngine(Settings(trading_mode="paper", max_order_krw=100_000))
    result = engine.check_order(OrderRequest(symbol="005930", side="BUY", quantity=1, price=60_000))
    assert result.approved


def test_market_order_uses_last_price():
    engine = RiskEngine(Settings(trading_mode="paper", max_order_krw=100_000))
    order = OrderRequest(symbol="005930", side="BUY", order_type="MARKET", quantity=1)
    assert engine.check_order(order, last_price=60_000.0).approved
    # 현재가를 못 구하면 평가 불가로 거절
    assert not engine.check_order(order).approved

