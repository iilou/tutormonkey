from decimal import Decimal
from urllib.parse import urlsplit
from uuid import UUID

from langfuse import Langfuse
from sqlalchemy import func, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.config import settings
from app.core.credits import is_global_limit_reached
from app.core.models import AiUsage
from evals.chat.errors import EvalError

LOCAL_HOSTS = ("localhost", "127.0.0.1")
HOSTED_ERROR = "The eval only runs on this machine, but {name} points at {host}. Check apps/api/.env.local."
UNTRACED_ERROR = (
    "Langfuse doesn't answer or refuses the keys, so this run wouldn't be traced. "
    "Start it with `node infra/local/start.mjs`, or set TRACING_ENABLED=false to run without traces."
)
GLOBAL_LIMIT_ERROR = "Today's AI spending reached GLOBAL_DAILY_LIMIT_USD. Raise it or wait until midnight UTC."


def check_everything_is_local() -> None:
    database = make_url(settings.database_url)
    storage_host = urlsplit(settings.storage_url).hostname
    hosts = [("DATABASE_URL", database.host), ("R2_ENDPOINT_URL", storage_host)]
    hosts += [("DATABASE_URL", database.query[name]) for name in ("host", "hostaddr") if name in database.query]
    if tracing.should_trace():
        hosts.append(("LANGFUSE_BASE_URL", urlsplit(settings.langfuse_base_url).hostname))
    for name, host in hosts:
        if host not in LOCAL_HOSTS:
            raise EvalError(HOSTED_ERROR.format(name=name, host=host))


def check_tracing(langfuse: Langfuse) -> None:
    if not tracing.should_trace():
        return
    try:
        langfuse.auth_check()
    except Exception as error:
        raise EvalError(UNTRACED_ERROR) from error


def check_global_limit(db: Session, is_local: bool) -> None:
    if not is_local and is_global_limit_reached(db):
        raise EvalError(GLOBAL_LIMIT_ERROR)


def spent_by_user(db: Session, user_id: UUID) -> Decimal:
    query = select(func.coalesce(func.sum(AiUsage.cost), 0)).where(AiUsage.user_id == user_id)
    return Decimal(db.scalar(query))
