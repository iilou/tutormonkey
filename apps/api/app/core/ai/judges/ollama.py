from dataclasses import replace
from decimal import Decimal

from app.core.ai.chat.base import ChatFinished, ChatProviderError, ChatRequest, PromptMessage, TextDelta
from app.core.ai.chat.models import CHAT_MODELS
from app.core.ai.chat.ollama_chat import OllamaChat
from app.core.ai.judges.base import JudgeError, JudgeReply, JudgeRequest
from app.core.ai.judges.prompts import JUDGE_PROMPT_VERSIONS, build_judge_prompt
from app.core.ai.judges.verdict import VERDICT_SCHEMA, read_verdict

MAX_REPLY_TOKENS = 512


class OllamaJudge:
    model_name = "qwen3:4b"

    def __init__(self) -> None:
        self.chat = OllamaChat()

    def judge(self, request: JudgeRequest) -> JudgeReply:
        instructions, content = build_judge_prompt(request)
        prompt_version = JUDGE_PROMPT_VERSIONS[request.criterion]
        model = next(model for model in CHAT_MODELS if model.id == self.model_name)
        chat_request = ChatRequest(
            model=replace(model, max_output_tokens=MAX_REPLY_TOKENS),
            instructions=instructions,
            messages=[PromptMessage("user", content)],
            prompt_version=prompt_version,
            output_schema=VERDICT_SCHEMA,
        )

        parts: list[str] = []
        finished = ChatFinished(input_tokens=0, output_tokens=0)
        try:
            for event in self.chat.stream(chat_request):
                if isinstance(event, TextDelta):
                    parts.append(event.text)
                else:
                    finished = event
        except ChatProviderError as error:
            raise JudgeError(f"The judge call failed: {error}") from None

        verdict = read_verdict("".join(parts))
        if verdict is None:
            raise JudgeError("The judge's reply couldn't be read.")
        return JudgeReply(
            verdict=verdict["verdict"],
            justification=verdict["justification"],
            input_tokens=finished.input_tokens,
            output_tokens=finished.output_tokens,
            cost=Decimal(0),
            prompt_version=prompt_version,
        )
