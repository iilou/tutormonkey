import json
from dataclasses import replace
from decimal import Decimal
from types import SimpleNamespace

import httpx
import openai
import pytest
from pydantic import SecretStr

from app.core.ai.judges import openrouter
from app.core.ai.judges.base import JudgeError, JudgeRequest, get_judge
from app.core.ai.judges.ollama import OllamaJudge
from app.core.ai.judges.prompts import build_judge_prompt
from tests.fakes import FakeChatProvider

PASSAGE = "Zygomorphic flowers are bilaterally symmetric."
REFERENCE = "They are bilaterally symmetric."


def judge_request(criterion: str = "faithfulness") -> JudgeRequest:
    return JudgeRequest(
        criterion=criterion,
        question="What are zygomorphic flowers?",
        passages=[{"source_id": "S1", "text": PASSAGE}],
        answer="They are bilaterally symmetric [[S1]].",
        reference_answer=REFERENCE,
        covered="nothing",
    )


def reply(content: str) -> SimpleNamespace:
    message = SimpleNamespace(content=content)
    usage = SimpleNamespace(prompt_tokens=1000, completion_tokens=100)
    return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=usage)


@pytest.fixture
def openrouter_replies(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openrouter_api_key", SecretStr("sk-or-test"))
    calls = []
    queued = []

    def create(**kwargs):
        calls.append(kwargs)
        next_reply = queued.pop(0)
        if isinstance(next_reply, Exception):
            raise next_reply
        if isinstance(next_reply, SimpleNamespace):
            return next_reply
        return reply(next_reply)

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(openrouter, "get_client", lambda: client)

    def queue(*replies) -> list[dict]:
        queued.extend(replies)
        return calls

    return queue


def test_a_verdict_is_read_from_the_json_reply(openrouter_replies):
    openrouter_replies('{"justification": "S1 says so.", "verdict": true}')

    answer = get_judge().judge(judge_request())

    assert answer.verdict is True
    assert answer.justification == "S1 says so."
    assert answer.prompt_version == "judge-faithfulness-v2"
    assert answer.input_tokens == 1000
    assert answer.output_tokens == 100
    assert answer.cost == Decimal("0.000078")


def test_the_call_is_pinned_to_the_model_and_host(openrouter_replies):
    calls = openrouter_replies('{"justification": "Fine.", "verdict": false}')

    get_judge().judge(judge_request())

    [call] = calls
    assert call["model"] == "deepseek/deepseek-v4-flash-0731"
    assert call["temperature"] == 0
    assert call["max_tokens"] == 1024
    assert call["extra_body"]["provider"] == {
        "order": ["deepinfra/fp8"],
        "allow_fallbacks": False,
        "require_parameters": True,
    }
    assert call["extra_body"]["reasoning"] == {"enabled": False}
    assert call["response_format"]["type"] == "json_schema"


def test_a_bad_reply_is_retried_once_and_both_attempts_are_paid_for(openrouter_replies):
    calls = openrouter_replies("not json", '{"justification": "Fine.", "verdict": true}')

    answer = get_judge().judge(judge_request())

    assert answer.verdict is True
    assert len(calls) == 2
    assert answer.input_tokens == 2000
    assert answer.cost == Decimal("0.000156")


def test_two_bad_replies_raise_a_judge_error_that_carries_the_cost(openrouter_replies):
    openrouter_replies('{"justification": "x"}', '{"justification": "x", "verdict": "true"}')

    with pytest.raises(JudgeError) as raised:
        get_judge().judge(judge_request())

    assert raised.value.cost == Decimal("0.000156")


def test_api_errors_become_judge_errors(openrouter_replies):
    request = httpx.Request("POST", "https://openrouter.ai")
    openrouter_replies(openai.APIConnectionError(request=request))

    with pytest.raises(JudgeError):
        get_judge().judge(judge_request())


@pytest.fixture
def ollama_judge():
    def reply_with(content: str = "", fail_with: str | None = None) -> tuple[OllamaJudge, FakeChatProvider]:
        judge = get_judge(is_local=True)
        judge.chat = FakeChatProvider([content], fail_with=fail_with)
        return judge, judge.chat

    return reply_with


def test_the_local_judge_reads_a_verdict_for_free(ollama_judge):
    judge, chat = ollama_judge('{"justification": "S1 says so.", "verdict": false}')

    answer = judge.judge(judge_request())

    assert answer.verdict is False
    assert answer.justification == "S1 says so."
    assert answer.cost == 0
    assert chat.requests[0].model.is_local
    assert chat.requests[0].output_schema["required"] == ["justification", "verdict"]


@pytest.mark.parametrize("reply", [{"content": "not json"}, {"fail_with": "Ollama is down."}])
def test_local_judge_failures_become_judge_errors(ollama_judge, reply):
    judge, _ = ollama_judge(**reply)

    with pytest.raises(JudgeError):
        judge.judge(judge_request())


def test_each_prompt_carries_only_its_inputs():
    _, faithfulness = build_judge_prompt(judge_request("faithfulness"))
    _, correctness = build_judge_prompt(judge_request("answer_correctness"))
    _, gap = build_judge_prompt(judge_request("gap_disclosure"))

    assert PASSAGE in faithfulness
    assert "bilaterally symmetric [[S1]]" in faithfulness
    assert REFERENCE not in faithfulness
    assert REFERENCE in correctness
    assert PASSAGE not in correctness
    assert "covered" not in json.loads(correctness)
    assert json.loads(gap)["covered"] == "nothing"
    assert json.loads(gap)["reference_answer"] == REFERENCE
    assert PASSAGE not in gap


@pytest.mark.parametrize(
    ("answer", "first"),
    [
        ("I couldn't find that in your files. It was John.", "I couldn't find that in your files."),
        ("John designed it\n\nYour files don't say so.", "John designed it"),
        ("It took 1.5 years. I couldn't find why.", "It took 1.5 years."),
        ("John", "John"),
        ("", ""),
    ],
)
def test_the_gap_judge_gets_the_first_sentence_on_its_own(answer, first):
    _, content = build_judge_prompt(replace(judge_request("gap_disclosure"), answer=answer))

    assert json.loads(content)["first_sentence"] == first


@pytest.mark.parametrize(
    ("criterion", "rule"),
    [
        ("faithfulness", "or the answer marks it as not from them"),
        ("citation_correctness", "Every [[S#]] supports its sentence"),
        ("gap_disclosure", "The notice comes first"),
        ("answer_correctness", "key facts of the reference answer"),
    ],
)
def test_each_prompt_states_its_pass_rule(criterion, rule):
    instructions, _ = build_judge_prompt(judge_request(criterion))

    assert rule in instructions


def test_rate_limits_are_retried_by_the_client(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openrouter_api_key", SecretStr("sk-or-test"))
    openrouter.get_client.cache_clear()

    client = openrouter.get_client()

    assert client.max_retries == 3
    assert str(client.base_url).startswith("https://openrouter.ai/api/v1")
    openrouter.get_client.cache_clear()


def test_a_reply_without_choices_or_usage_is_a_bad_reply(openrouter_replies):
    empty = SimpleNamespace(choices=None, usage=None)
    calls = openrouter_replies(empty, empty)

    with pytest.raises(JudgeError) as raised:
        get_judge().judge(judge_request())

    assert len(calls) == 2
    assert raised.value.cost == Decimal(0)
