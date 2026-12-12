from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]
KNOWLEDGE_BASE_DIR = ROOT_DIR / "knowledge_base"
UPLOADED_DOCS_DIR = BACKEND_DIR / "uploaded_docs"


class Settings(BaseSettings):
    APP_NAME: str = "College Grievance and Request Management Portal"
    APP_ENV: str = "development"
    SECRET_KEY: str = "dev-college-portal-secret-key-change-in-production-9f8e7d6c"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    DATABASE_URL: str = f"sqlite:///{(BACKEND_DIR / 'campusflow.db').as_posix()}"
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_PUBLISHABLE_KEY: str = ""
    SUPABASE_SECRET_KEY: str = ""
    SUPABASE_JWKS_URL: str = ""
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-20b"
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_EMBEDDING_MODEL: str = "text-embedding-004"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def groq_configured(self) -> bool:
        return bool(self.GROQ_API_KEY and self.GROQ_API_KEY.strip())

    @property
    def gemini_configured(self) -> bool:
        return bool(self.GEMINI_API_KEY and self.GEMINI_API_KEY.strip())

    @property
    def llm_configured(self) -> bool:
        return self.groq_configured or self.gemini_configured

    @property
    def supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL.strip() and (self.SUPABASE_SECRET_KEY.strip() or self.SUPABASE_ANON_KEY.strip()))

    @property
    def postgres_configured(self) -> bool:
        return self.DATABASE_URL.strip().startswith(("postgres://", "postgresql://"))

    @property
    def razorpay_configured(self) -> bool:
        return bool(self.RAZORPAY_KEY_ID.strip() and self.RAZORPAY_KEY_SECRET.strip())


@lru_cache()
def get_settings() -> Settings:
    return Settings()
