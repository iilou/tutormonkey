import json
import logging
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app.core.models import AiUsage
from tests.fakes import FakeChatProvider, FakeEmbedder, understands
from tests.test_chat import ask, parse_events


def test_rewritten_query_is_searched_and_original_question_is_answered(client, conversation, fake_ai):
    embedder = FakeEmbedder()
    provider = fake_ai(FakeChatProvider(["OK"]), embedder, understands('"mitochondria function"'))

    ask(client, conversation, question="What does it do?")

    assert embedder.queries == ["mitochondria function"]
    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["question"] == "What does it do?"


def test_understanding_runs_on_the_chat_model(client, conversation, fake_ai, test_settings, monkeypatch):
    understander = understands("query")
    fake_ai(FakeChatProvider(["OK"]), rewriter=understander)
    monkeypatch.setattr(test_settings, "openai_api_key", "key")
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal("1"))

    ask(client, conversation, model="gpt-6-luna")

    request = understander.requests[0]
    assert request.model.id == "gpt-6-luna"
    assert request.model.max_output_tokens == 700
    assert request.output_schema["additionalProperties"] is False
    assert request.prompt_version == "understand-v2"


def test_understanding_sees_history_and_reader_context(client, conversation, fake_ai):
    understander = understands("query")
    fake_ai(FakeChatProvider(["Answer"]), rewriter=understander)
    context = [{"kind": "pdf", "page": 1, "text": "mitochondria"}]

    ask(client, conversation, question="First?")
    ask(client, conversation, question="And that?", context=context)

    sent = json.loads(understander.requests[1].messages[0].content)
    assert sent["message"] == "And that?"
    assert sent["reader_context"] == [{"document": "notes.pdf", **context[0]}]
    assert sent["recent_conversation"] == [{"question": "First?", "answer": "Answer"}]


def test_a_failed_call_falls_back_to_the_original_question(client, conversation, fake_ai, caplog):
    embedder = FakeEmbedder()
    fake_ai(FakeChatProvider(["OK"]), embedder, FakeChatProvider([], fail_with="busy"))

    with caplog.at_level(logging.WARNING):
        response = ask(client, conversation, question="What is this?")

    assert parse_events(response.text)[-1][1]["status"] == "completed"
    assert embedder.queries == ["What is this?"]
    assert "The model call failed: busy" in caplog.text


@pytest.mark.parametrize("reply_parts", [[], ["Half an answer"]])
def test_a_failed_call_is_still_charged(
    client, conversation, fake_ai, test_settings, monkeypatch, session, reply_parts
):
    fake_ai(FakeChatProvider(["OK"]), rewriter=FakeChatProvider(reply_parts, fail_with="timed out"))
    monkeypatch.setattr(test_settings, "anthropic_api_key", "key")
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal("1"))

    ask(client, conversation, model="claude-haiku-5-5")

    costs = session.scalars(select(AiUsage.cost).where(AiUsage.model == "claude-haiku-5-5")).all()
    assert len(costs) == 2
    assert all(cost > 0 for cost in costs)


def test_hosted_understanding_usage_is_recorded(client, conversation, fake_ai, test_settings, monkeypatch, session):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "anthropic_api_key", "key")
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal("1"))

    ask(client, conversation, model="claude-haiku-5-5")

    query = select(func.count()).select_from(AiUsage).where(AiUsage.model == "claude-haiku-5-5", AiUsage.kind == "chat")
    assert session.scalar(query) == 2


def test_a_cut_off_reply_falls_back_to_the_original_question(client, conversation, fake_ai, caplog):
    embedder = FakeEmbedder()
    understander = FakeChatProvider(["We are given the reader's question"], hit_output_limit=True)
    fake_ai(FakeChatProvider(["OK"]), embedder, understander)

    with caplog.at_level(logging.WARNING):
        ask(client, conversation, question="what are embeddings")

    assert embedder.queries == ["what are embeddings"]
    assert "The reply was cut off." in caplog.text


@pytest.mark.parametrize("reply", ["We are given a question.", '{"search_query": "x"}'])
def test_an_invalid_reply_falls_back_to_the_original_question(client, conversation, fake_ai, caplog, reply):
    embedder = FakeEmbedder()
    fake_ai(FakeChatProvider(["OK"]), embedder, FakeChatProvider([reply]))

    with caplog.at_level(logging.WARNING):
        ask(client, conversation, question="what are embeddings")

    assert embedder.queries == ["what are embeddings"]
    assert "The reply didn't match the schema." in caplog.text


@pytest.mark.parametrize("query", ["", "two\nlines"])
def test_an_unusable_query_falls_back_to_the_original_question(client, conversation, fake_ai, query):
    embedder = FakeEmbedder()
    fake_ai(FakeChatProvider(["OK"]), embedder, understands(query))

    ask(client, conversation, question="what are embeddings")

    assert embedder.queries == ["what are embeddings"]
