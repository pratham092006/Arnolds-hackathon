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
    # Optional local model on Ollama (e.g. http://100.81.161.57:11434 over Tailscale). Tried
    # after Claude, or first when LOCAL_LLM_FIRST=true. Unset = Claude and rules only.
    local_llm_url: str | None = None
    local_llm_model: str = "gemma3:12b"
    local_llm_timeout_seconds: float = 30.0
    local_llm_first: bool = False

    # Optional local, multilingual whisper.cpp executable and model for A5 voice input.
    whisper_cli: str | None = None
    whisper_model: str | None = None

    # Escalation engine
    escalation_scan_seconds: int = 30
    demo_mode: bool = False
    # In demo mode, one SLA hour lasts this many real seconds (PRD: "hours to seconds").
    demo_seconds_per_hour: float = 1.0
    run_scheduler: bool = True

    cors_origins: str = "http://localhost:3000"

    # Real email for L2 (District SP) escalation alerts. Off unless SMTP_USER, SMTP_PASSWORD and
    # L2_ALERT_EMAIL are all set. For Gmail use an app password, never the account password.
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    email_from: str | None = None  # defaults to smtp_user
    l2_alert_email: str | None = None  # demo: every L2 alert goes to this inbox
    web_base_url: str = "http://localhost:3000"  # for links in emails

    # Per-user / per-IP rate limits. Set RATE_LIMIT_ENABLED=false for demo rehearsals, where
    # everyone files as the same demo citizen.
    rate_limit_enabled: bool = True


settings = Settings()
