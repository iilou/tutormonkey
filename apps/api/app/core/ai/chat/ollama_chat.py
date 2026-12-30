from collections.abc import Iterator

import httpx
import ollama

from app.core.ai.chat.base import (
    FAILED_MESSAGE,
    TIMEOUT_MESSAGE,
    ChatEvent,
    ChatFinished,
    ChatProviderError,
    ChatRequest,
    TextDelta,
)

OLLAMA_URL = "http://127.0.0.1:11434"
TIMEOUT_SECONDS = 180
NOT_RUNNING_MESSAGE = "Ollama isn't running, or this model isn't installed. Run `ollama pull <model>`."

MODELS_WITH_THINK_SWITCH = {"qwen3:4b"}


class OllamaChat:
    def __init__(self) -> None:
        self.client = ollama.Client(host=OLLAMA_URL, timeout=TIMEOUT_SECONDS)

    def stream(self, request: ChatRequest) -> Iterator[ChatEvent]:
        model = request.model
        messages = [{"role": "system", "content": request.instructions}]
        for message in request.messages:
            messages.append({"role": message.role, "content": message.content})

        think = None
        if model.id in MODELS_WITH_THINK_SWITCH:
            think = False

        output_options = {}
        if request.output_schema is not None:
            output_options["format"] = request.output_schema

        try:
            chunks = self.client.chat(
                model=model.id,
                messages=messages,
                think=think,
                options={
                    "num_predict": model.max_output_tokens,
                    "num_ctx": model.max_input_tokens + model.max_output_tokens,
                },
                stream=True,
                **output_options,
            )
            for chunk in chunks:
                if chunk.message.content:
                    yield TextDelta(chunk.message.content)
                if chunk.done:
                    yield ChatFinished(
                        input_tokens=chunk.prompt_eval_count or 0,
                        output_tokens=chunk.eval_count or 0,
                        hit_output_limit=chunk.done_reason == "length",
                    )
                    return

        except httpx.TimeoutException:
            raise ChatProviderError(TIMEOUT_MESSAGE) from None
        except (ollama.ResponseError, ConnectionError, httpx.HTTPError):
            raise ChatProviderError(NOT_RUNNING_MESSAGE) from None

        raise ChatProviderError(FAILED_MESSAGE)
