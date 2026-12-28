from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Service Monitor"
    environment: str = "local"
    scheduler_enabled: bool = True
    registration_enabled: bool = True
    demo_enabled: bool = False
    demo_email: str = "demo@gerardtorr.es"
    max_services_per_user: int = 10
    min_user_interval_minutes: int = 5

    telegram_bot_token: str | None = None
    telegram_chat_ids: str | None = None  # one or more comma-separated chat IDs

    @property
    def telegram_chat_id_list(self) -> list[str]:
        """Split "123,-100456" into ["123", "-100456"]."""
        if not self.telegram_chat_ids:
            return []
        return [chat_id.strip() for chat_id in self.telegram_chat_ids.split(",") if chat_id.strip()]

    jwt_secret_key: str = Field(min_length=32)  # required; short keys are easy to brute-force
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    postgres_user: str
    postgres_password: str
    postgres_db: str
    postgres_host: str = "localhost"
    postgres_port: int = 5432

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+psycopg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )


settings = Settings()
