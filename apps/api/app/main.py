from fastapi import FastAPI

from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.core.config import Settings
from app.core.security import SupabaseTokenVerifier


def create_app() -> FastAPI:
    settings = Settings.from_env()
    api = FastAPI(
        title="TutorMonkey API",
        openapi_url="/openapi.json" if settings.docs_enabled else None,
    )
    api.state.token_verifier = (
        SupabaseTokenVerifier(str(settings.supabase_url)) if settings.supabase_url else None
    )
    api.include_router(health_router)
    api.include_router(auth_router)
    return api
