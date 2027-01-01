from app.core.ai.chat.models import ChatModel, find_available_chat_model
from app.core.config import settings
from evals.shared.errors import EvalError

UNAVAILABLE_ERROR = "{model} isn't available. Set its API key and GLOBAL_DAILY_LIMIT_USD, or choose another model."
MISSING_KEY_ERROR = "A paid run also needs {name}."


def choose_chat_model(name: str, paid_key: str) -> ChatModel:
    model = find_available_chat_model(name)
    if model is None:
        raise EvalError(UNAVAILABLE_ERROR.format(model=name))
    if not model.is_local and getattr(settings, paid_key.lower()) is None:
        raise EvalError(MISSING_KEY_ERROR.format(name=paid_key))
    return model
