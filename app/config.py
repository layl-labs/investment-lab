from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite+aiosqlite:///data/ai_leader.db"
    toss_base_url: str = "https://openapi.tossinvest.com"
    toss_client_id: str = ""
    toss_client_secret: str = ""
    toss_account_seq: str = ""
    openai_api_key: str = ""
    dart_api_key: str = ""
    quick_model: str = "gpt-5.6-luna"
    deep_model: str = "gpt-5.6-terra"
    openai_reasoning_effort: str = "medium"
    telegram_bot_token: str = ""
    telegram_chat_ids: str = ""  # 쉼표 구분 (본인, 여자친구)
    auto_analysis_enabled: bool = True
    auto_analysis_hour: int = 16    # KST, 장 마감 후
    auto_analysis_minute: int = 10
    dashboard_url: str = "http://localhost:5173"
    trading_mode: Literal["paper", "approval", "live"] = "paper"
    live_trading_enabled: bool = False
    order_approval_required: bool = True
    max_position_weight: float = 0.10
    max_order_krw: int = 1_000_000
    max_daily_loss_krw: int = 300_000


@lru_cache
def get_settings() -> Settings:
    return Settings()
