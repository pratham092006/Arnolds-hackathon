from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./cyber_suraksha.db"

    # Auth. When SUPABASE_JWT_SECRET is unset the API runs in dev auth mode and trusts the
    # X-Demo-User header. Never deploy without the secret.
    supabase_jwt_secret: str | None = None

    # AI. When ANTHROPIC_API_KEY is unset (or the call fails) the rule-based fallback is used.
    anthropic_api_key: str | None = None
    anthropic_model: str = "claude-opus-5-5"
    ai_timeout_seconds: float = 20.0

    # Escalation engine
    escalation_scan_seconds: int = 30
    demo_mode: bool = False
    # In demo mode, one SLA hour lasts this many real seconds (PRD: "hours to seconds").
    demo_seconds_per_hour: float = 1.0
    run_scheduler: bool = True

    cors_origins: str = "http://localhost:3000"

    # Per-user / per-IP rate limits. Set RATE_LIMIT_ENABLED=false for demo rehearsals, where
    # everyone files as the same demo citizen.
    rate_limit_enabled: bool = True


settings = Settings()
