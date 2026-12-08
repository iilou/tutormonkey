import json
from decimal import Decimal
from functools import cache

import openai

from app.core.ai.judges.base import JudgeError, JudgeReply, JudgeRequest
from app.core.ai.judges.prompts import JUDGE_PROMPT_VERSIONS, build_judge_prompt
from app.core.config import settings

OPENROUTER_URL = "https://openrouter.ai/api/v1"
TIMEOUT_SECONDS = 60
ATTEMPTS = 2
RATE_LIMIT_RETRIES = 3
MAX_REPLY_TOKENS = 1024
PINNED_ROUTE = {
    "provider": {"order": ["deepinfra/fp8"], "allow_fallbacks": False, "require_parameters": True},
    "reasoning": {"enabled": False},
}
VERDICT_FORMAT = {
    "type": "json_schema",
    "json_schema": {
        "name": "verdict",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "justification": {"type": "string"},
                "verdict": {"type": "boolean"},
            },
            "required": ["justification", "verdict"],
            "additionalProperties": False,
        },
    },
}


class OpenRouterJudge:
    model_name = "deepseek/deepseek-v4-flash-0731"
    input_usd_per_million = Decimal("0.06")
    output_usd_per_million = Decimal("0.18")

    def judge(self, request: JudgeRequest) -> JudgeReply:
        instructions, content = build_judge_prompt(request)
        input_tokens = 0
        output_tokens = 0
        for _ in range(ATTEMPTS):
            try:
                response = self.ask(instructions, content)
            except openai.APIError as error:
                cost = self.cost(input_tokens, output_tokens)
                raise JudgeError(f"The judge call failed: {error}", cost=cost) from None

            if response.usage is not None:
                input_tokens += response.usage.prompt_tokens
                output_tokens += response.usage.completion_tokens
            verdict = read_verdict(reply_content(response))
            if verdict is not None:
                return JudgeReply(
                    verdict=verdict["verdict"],
                    justification=verdict["justification"],
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    cost=self.cost(input_tokens, output_tokens),
                    prompt_version=JUDGE_PROMPT_VERSIONS[request.criterion],
                )

        cost = self.cost(input_tokens, output_tokens)
        raise JudgeError("The judge's reply couldn't be read twice in a row.", cost=cost)

    def ask(self, instructions: str, content: str):
        return get_client().chat.completions.create(
            model=self.model_name,
            messages=[
                {"role": "system", "content": instructions},
                {"role": "user", "content": content},
            ],
            temperature=0,
            max_tokens=MAX_REPLY_TOKENS,
            response_format=VERDICT_FORMAT,
            extra_body=PINNED_ROUTE,
        )

    def cost(self, input_tokens: int, output_tokens: int) -> Decimal:
        input_cost = input_tokens * self.input_usd_per_million
        output_cost = output_tokens * self.output_usd_per_million
        return (input_cost + output_cost) / 1_000_000


def reply_content(response) -> str | None:
    if not response.choices:
        return None
    return response.choices[0].message.content


def read_verdict(content: str | None) -> dict | None:
    try:
        reply = json.loads(content or "")
    except json.JSONDecodeError:
        return None
    if not isinstance(reply, dict):
        return None
    has_verdict = isinstance(reply.get("verdict"), bool)
    has_justification = isinstance(reply.get("justification"), str)
    if has_verdict and has_justification:
        return reply
    return None


@cache
def get_client() -> openai.OpenAI:
    api_key = settings.openrouter_api_key.get_secret_value() if settings.openrouter_api_key else None
    return openai.OpenAI(
        api_key=api_key,
        base_url=OPENROUTER_URL,
        max_retries=RATE_LIMIT_RETRIES,
        timeout=TIMEOUT_SECONDS,
    )
