from fastapi import FastAPI

from app.api.health import router as health_router
from app.core.config import Settings


def create_app() -> FastAPI:
    settings = Settings.from_env()
    api = FastAPI(
        title="TutorMonkey API",
        openapi_url="/openapi.json" if settings.docs_enabled else None,
    )
    api.include_router(health_router)
    return api
