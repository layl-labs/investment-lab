from app.config import Settings
from app.domain import OrderRequest, RiskResult


class RiskEngine:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def check_order(self, order: OrderRequest, last_price: float | None = None) -> RiskResult:
        price = order.price or last_price or 0
        value = round(price * order.quantity)
        reasons: list[str] = []
        if order.order_type == "LIMIT" and order.price is None:
            reasons.append("지정가 주문에는 가격이 필요합니다.")
        if value <= 0:
            reasons.append("주문 평가금액을 계산할 수 없습니다.")
        if value > self.settings.max_order_krw:
            reasons.append(f"주문금액이 한도 {self.settings.max_order_krw:,}원을 초과합니다.")
        if self.settings.trading_mode != "paper" and self.settings.order_approval_required and not order.approval_token:
            reasons.append("실계좌 주문에는 사용자 승인 토큰이 필요합니다.")
        if self.settings.trading_mode == "live" and not self.settings.live_trading_enabled:
            reasons.append("LIVE_TRADING_ENABLED가 꺼져 있습니다.")
        return RiskResult(approved=not reasons, reasons=reasons, estimated_value=value)

