from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.core.models import AiUsage, Profile
from app.core.small_model import TIMEOUT_SECONDS, SmallModelAi
from app.core.titles import TITLE_OUTPUT_TOKENS
from app.features.notes.titles import title_from_text, write_title
from tests.fakes import FakeChatProvider

CONTENT = "## Outer **times** inner [[S1]]\n\nDifferentiate both."
FALLBACK = "Outer times inner"


@pytest.fixture
def paid_models(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openai_api_key", "key")
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal("10"))


@pytest.fixture
def title_for(session, create_user):
    user_id, _ = create_user()

    def ask(provider: FakeChatProvider) -> str:
        return write_title(session, user_id, SmallModelAi(provider_for=lambda model: provider), CONTENT)

    ask.user_id = user_id
    return ask


def test_the_cheap_model_writes_a_short_title(title_for, paid_models, session):
    provider = FakeChatProvider(['"Chain ', 'rule."\n'])

    assert title_for(provider) == "Chain rule"

    request = provider.requests[0]
    assert request.model.id == "gpt-6-luna"
    assert request.model.max_output_tokens == TITLE_OUTPUT_TOKENS
    assert request.timeout_seconds == TIMEOUT_SECONDS
    usage = session.scalars(select(AiUsage).where(AiUsage.user_id == title_for.user_id)).all()
    assert [(row.kind, row.input_tokens, row.output_tokens) for row in usage] == [("chat", 100, 20)]
    assert session.get(Profile, title_for.user_id).llm_credit < Decimal("1.40")


@pytest.mark.parametrize(
    "provider",
    [
        FakeChatProvider(["Chain"], fail_with="The model took too long to respond."),
        FakeChatProvider(["Chain"], hit_output_limit=True),
        FakeChatProvider([]),
        FakeChatProvider(["word " * 60]),
    ],
    ids=["failed", "cut-off", "empty", "too-long"],
)
def test_a_bad_reply_falls_back_to_the_first_line(title_for, paid_models, provider):
    assert title_for(provider) == FALLBACK


def test_no_credit_falls_back_without_a_model_call(title_for, paid_models, session):
    session.execute(update(Profile).where(Profile.user_id == title_for.user_id).values(llm_credit=Decimal("-0.01")))
    session.commit()
    provider = FakeChatProvider(["Unused"])

    assert title_for(provider) == FALLBACK
    assert provider.requests == []


def test_no_available_model_falls_back(title_for, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "environment", "production")

    assert title_for(FakeChatProvider(["Unused"])) == FALLBACK


@pytest.mark.parametrize(
    ("content", "title"),
    [
        ("1. First step", "First step"),
        ("- `heapify` runs in O(n)", "heapify runs in O(n)"),
        ("A* search beats snake_case", "A* search beats snake_case"),
        ("---\n\nAfter a rule", "After a rule"),
        ("[[S1]]", "Untitled"),
        ("word " * 40, "word " * 14 + "word…"),
    ],
)
def test_first_line_titles_drop_markdown(content, title):
    assert title_from_text(content) == title
    assert len(title_from_text(content)) <= 80
