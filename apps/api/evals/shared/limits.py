from urllib.parse import urlsplit

from langfuse import Langfuse
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.config import settings
from app.core.credits import is_global_limit_reached
from evals.shared.errors import EvalError

LOCAL_HOSTS = ("localhost", "127.0.0.1")
HOSTED_ERROR = "The eval only runs on this machine, but {name} points at {host}. Check apps/api/.env.local."
UNTRACED_ERROR = (
    "Langfuse doesn't answer or refuses the keys, so this run wouldn't be traced. "
    "Start it with `node infra/local/start.mjs`, or set TRACING_ENABLED=false to run without traces."
)
GLOBAL_LIMIT_ERROR = "Today's AI spending reached GLOBAL_DAILY_LIMIT_USD. Raise it or wait until midnight UTC."


def check_everything_is_local() -> None:
    database = make_url(settings.database_url)
    check_host("DATABASE_URL", database.host)
    for name in ("host", "hostaddr"):
        if name in database.query:
            check_host("DATABASE_URL", database.query[name])
    check_host("R2_ENDPOINT_URL", urlsplit(settings.storage_url).hostname)


def check_tracing(langfuse: Langfuse) -> None:
    if not tracing.should_trace():
        return
    check_host("LANGFUSE_BASE_URL", urlsplit(settings.langfuse_base_url).hostname)
    try:
        langfuse.auth_check()
    except Exception as error:
        raise EvalError(UNTRACED_ERROR) from error


def check_host(name: str, host: str | None) -> None:
    if host not in LOCAL_HOSTS:
        raise EvalError(HOSTED_ERROR.format(name=name, host=host))


def check_global_limit(db: Session, is_local: bool) -> None:
    if not is_local and is_global_limit_reached(db):
        raise EvalError(GLOBAL_LIMIT_ERROR)
