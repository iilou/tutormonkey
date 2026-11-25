import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from openai import AsyncOpenAI
from sqlalchemy.orm import sessionmaker

from app.api.annotations import router as annotations_router
from app.api.auth import router as auth_router
from app.api.chat_requests import router as chat_requests_router
from app.api.chat_stream import router as chat_stream_router
from app.api.conversations import router as conversations_router
from app.api.documents import router as documents_router
from app.api.errors import register_error_handlers
from app.api.health import router as health_router
from app.api.models import router as models_router
from app.core.config import Settings
from app.core.database import create_database_engine
from app.core.security import SupabaseTokenVerifier
from app.integrations.openai_chat import OpenAIChatProvider
from app.integrations.r2 import R2Storage
from app.services.chat_recovery import recover_chat_requests
from app.services.chat_request_service import ChatRequestService


def create_app() -> FastAPI:
    settings = Settings.from_env()
    engine = (
        create_database_engine(settings.database_url.get_secret_value())
        if settings.database_url else None
    )
    sessions = sessionmaker(bind=engine) if engine is not None else None

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        stop = asyncio.Event()
        client = None
        if sessions is not None and settings.chat_budget_configured and settings.openai_api_key is not None:
            # The SDK's debug logs can include full request payloads.
            logging.getLogger("openai").setLevel(logging.WARNING)
            client = AsyncOpenAI(
                api_key=settings.openai_api_key.get_secret_value(), base_url="https://api.openai.com/v1",
            )
            app.state.chat_provider = OpenAIChatProvider(client)
        recovery = (
            asyncio.create_task(recover_chat_requests(ChatRequestService(sessions, settings), stop))
            if sessions is not None else None
        )
        try:
            yield
        finally:
            try:
                if recovery is not None:
                    stop.set()
                    await recovery
            finally:
                if client is not None:
                    await client.close()
                if engine is not None:
                    engine.dispose()

    api = FastAPI(
        title="TutorMonkey API",
        openapi_url="/openapi.json" if settings.docs_enabled else None,
        lifespan=lifespan,
    )
    api.state.token_verifier = (
        SupabaseTokenVerifier(str(settings.supabase_url)) if settings.supabase_url else None
    )
    api.state.database_sessions = sessions
    api.state.settings = settings
    api.state.chat_provider = None
    api.state.object_storage = (
        R2Storage(
            settings.r2_account_id,
            settings.r2_access_key_id.get_secret_value(),
            settings.r2_secret_access_key.get_secret_value(),
            settings.r2_bucket_name,
        )
        if settings.r2_account_id and settings.r2_access_key_id
        and settings.r2_secret_access_key and settings.r2_bucket_name
        else None
    )
    register_error_handlers(api)
    api.include_router(health_router)
    api.include_router(auth_router)
    api.include_router(documents_router)
    api.include_router(conversations_router)
    api.include_router(annotations_router)
    api.include_router(models_router)
    api.include_router(chat_requests_router)
    api.include_router(chat_stream_router)
    return api
