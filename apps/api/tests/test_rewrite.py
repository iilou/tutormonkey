import json
import logging
from decimal import Decimal

from sqlalchemy import func, select

from app.core.models import AiUsage
from tests.fakes import FakeChatProvider, FakeEmbedder
from tests.test_chat import ask, parse_events


def test_rewritten_query_is_searched_and_original_question_is_answered(client, conversation, fake_ai):
    embedder = FakeEmbedder()
    provider = fake_ai(FakeChatProvider(["OK"]), embedder, FakeChatProvider(['"mitochondria function"']))

    ask(client, conversation, question="What does it do?")

    assert embedder.queries == ["mitochondria function"]
    prompt = json.loads(provider.requests[0].messages[-1].content)
    assert prompt["question"] == "What does it do?"


def test_rewrite_runs_on_the_chat_model(client, conversation, fake_ai, test_settings, monkeypatch):
    rewriter = FakeChatProvider(["query"])
    fake_ai(FakeChatProvider(["OK"]), rewriter=rewriter)
    monkeypatch.setattr(test_settings, "openai_api_key", "key")
    monkeypatch.setattr(test_settings, "chat_daily_limit_usd", Decimal("1"))

    ask(client, conversation, model="gpt-6-luna")

    request = rewriter.requests[0]
    assert request.model.id == "gpt-6-luna"
    assert request.model.max_output_tokens == 60
    assert request.prompt_version == "rewrite-v2"


def test_rewrite_sees_history_and_reader_context(client, conversation, fake_ai):
    rewriter = FakeChatProvider(["query"])
    fake_ai(FakeChatProvider(["Answer"]), rewriter=rewriter)
    context = [{"kind": "text", "start": 4, "end": 16, "text": "mitochondria"}]

    ask(client, conversation, question="First?")
    ask(client, conversation, question="And that?", context=context)

    rewrite_data = json.loads(rewriter.requests[1].messages[0].content)
    assert rewrite_data["question"] == "And that?"
    assert rewrite_data["reader_context"] == [{"document": "notes.txt", **context[0]}]
    assert rewrite_data["recent_conversation"] == [{"question": "First?", "answer": "Answer"}]


def test_rewrite_failure_falls_back_to_the_original_question(client, conversation, fake_ai, caplog):
    embedder = FakeEmbedder()
    fake_ai(FakeChatProvider(["OK"]), embedder, FakeChatProvider([], fail_with="busy"))

    with caplog.at_level(logging.WARNING):
        response = ask(client, conversation, question="What is this?")

    assert parse_events(response.text)[-1][1]["status"] == "completed"
    assert embedder.queries == ["What is this?"]
    assert "Query rewrite failed: busy" in caplog.text


def test_hosted_rewrite_usage_is_recorded(client, conversation, fake_ai, test_settings, monkeypatch, session):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "anthropic_api_key", "key")
    monkeypatch.setattr(test_settings, "chat_daily_limit_usd", Decimal("1"))

    ask(client, conversation, model="claude-haiku-5-5")

    query = select(func.count()).select_from(AiUsage).where(AiUsage.model == "claude-haiku-5-5", AiUsage.kind == "chat")
    assert session.scalar(query) == 2


def test_cut_off_rewrite_falls_back_to_the_original_question(client, conversation, fake_ai, caplog):
    embedder = FakeEmbedder()
    rewriter = FakeChatProvider(["We are given the reader's question"], hit_output_limit=True)
    fake_ai(FakeChatProvider(["OK"]), embedder, rewriter)

    with caplog.at_level(logging.WARNING):
        ask(client, conversation, question="what are embeddings")

    assert embedder.queries == ["what are embeddings"]
    assert "Query rewrite was cut off: We are given the reader's question" in caplog.text


def test_multiline_rewrite_falls_back_to_the_original_question(client, conversation, fake_ai, caplog):
    embedder = FakeEmbedder()
    fake_ai(FakeChatProvider(["OK"]), embedder, FakeChatProvider(["We are given:\n- a question"]))

    with caplog.at_level(logging.WARNING):
        ask(client, conversation, question="what are embeddings")

    assert embedder.queries == ["what are embeddings"]
    assert "Query rewrite was more than one line" in caplog.text
