import json

import pytest

from app.core.ai.chat_models import CHAT_MODELS
from app.features.indexing.chunking import TextChunk
from apps.api.evals.temp import generate_candidates
from apps.api.evals.temp.corpus import quote_is_in
from apps.api.evals.temp.generate_candidates import generate, shuffled_chunks
from apps.api.evals.temp.generation_prompt import check_candidate, leak_flags
from tests.fakes import FakeChatProvider

PASSAGE = (
    "The Phillips curve describes a tradeoff between unemployment and inflation.\n"
    "In the 1970s, stagflation, in which both inflation and unemployment were high, "
    "challenged this relationship."
)
HAIKU = next(model for model in CHAT_MODELS if model.id == "claude-haiku-5-5")


def reply(question: str, quote: str, answer: str = "Because of stagflation.") -> str:
    return json.dumps({"question": question, "quote": quote, "answer": answer})


def test_quote_match_ignores_case_and_line_breaks():
    assert quote_is_in("TRADEOFF between unemployment and inflation. In the 1970s", PASSAGE)


def test_quote_must_appear_in_passage():
    assert not quote_is_in("a tradeoff between growth and inflation", PASSAGE)
    assert not quote_is_in("   ", PASSAGE)


def test_valid_reply_becomes_candidate():
    text = reply("Why did the inflation tradeoff break down?", "both inflation and unemployment were high")

    candidate, reason = check_candidate(text, PASSAGE)

    assert reason == "ok"
    assert candidate.quote == "both inflation and unemployment were high"


def test_reply_in_code_fence_is_accepted():
    text = "```json\n" + reply("Why did the tradeoff fail?", "both inflation and unemployment were high") + "\n```"

    candidate, reason = check_candidate(text, PASSAGE)

    assert reason == "ok"


def test_bad_replies_are_rejected():
    invented_quote = reply("Why?", "inflation was caused by oil shocks in every country")

    assert check_candidate("not json", PASSAGE) == (None, "invalid-json")
    assert check_candidate('{"skip": true}', PASSAGE) == (None, "skipped-by-model")
    assert check_candidate('{"question": "Why?"}', PASSAGE) == (None, "missing-field")
    assert check_candidate(reply("Why?", "stagflation"), PASSAGE) == (None, "quote-length")
    assert check_candidate(invented_quote, PASSAGE) == (None, "quote-not-in-passage")


def test_leak_flag_needs_five_copied_words_in_a_row():
    copies_five = "Is there a tradeoff between unemployment and inflation?"
    copies_four = "Is it a tradeoff between unemployment or prices?"

    assert leak_flags(copies_five, PASSAGE) == ["copies-passage"]
    assert leak_flags(copies_four, PASSAGE) == []


def test_shuffle_is_seeded_and_skips_short_chunks():
    long_chunks = [TextChunk(f"chunk {index} " + "x" * 400, {"kind": "pdf", "page": index}) for index in range(10)]
    corpus = {"a.pdf": [TextChunk("short", {"kind": "pdf", "page": 1}), *long_chunks]}

    first = shuffled_chunks(corpus, seed=1)
    second = shuffled_chunks(corpus, seed=1)
    other = shuffled_chunks(corpus, seed=2)

    first_indexes = [index for index, _ in first["a.pdf"]]
    assert first_indexes == [index for index, _ in second["a.pdf"]]
    assert first_indexes != [index for index, _ in other["a.pdf"]]
    assert 0 not in first_indexes
    assert len(first_indexes) == 10


def test_generate_respects_quota_and_writes_rows(monkeypatch):
    chunks = [
        TextChunk(PASSAGE + f" Note {index}." + " filler" * 50, {"kind": "pdf", "page": index}) for index in range(30)
    ]
    corpus = {"Phillips_curve.pdf": chunks}
    provider = FakeChatProvider([reply("Why did the tradeoff fail?", "both inflation and unemployment were high")])
    monkeypatch.setattr(generate_candidates, "get_chat_provider", lambda model: provider)

    rows, results, tokens = generate(corpus, HAIKU, seed=1, limit=None)

    assert len(rows) == generate_candidates.DEFAULT_QUOTA
    assert len(provider.requests) == generate_candidates.DEFAULT_QUOTA
    assert rows[0]["candidate_id"] == "c001"
    assert rows[0]["document"] == "Phillips_curve.pdf"
    assert rows[0]["page"] == rows[0]["chunk_index"]
    assert rows[0]["generator"] == {"model": "claude-haiku-5-5", "seed": 1, "prompt_version": "v1"}
    assert tokens["input"] == 100 * generate_candidates.DEFAULT_QUOTA


def test_generate_replaces_skipped_chunks_and_stops_at_limit(monkeypatch):
    chunks = [TextChunk(PASSAGE + " filler" * 50, {"kind": "pdf", "page": index}) for index in range(30)]
    corpus = {"Phillips_curve.pdf": chunks}
    skipping = FakeChatProvider(['{"skip": true}'])
    monkeypatch.setattr(generate_candidates, "get_chat_provider", lambda model: skipping)

    rows, results, _ = generate(corpus, HAIKU, seed=1, limit=None)

    assert rows == []
    assert results[("Phillips_curve.pdf", "skipped-by-model")] == 8 * generate_candidates.ATTEMPTS_PER_QUOTA

    working = FakeChatProvider([reply("Why did the tradeoff fail?", "both inflation and unemployment were high")])
    monkeypatch.setattr(generate_candidates, "get_chat_provider", lambda model: working)

    limited_rows, _, _ = generate(corpus, HAIKU, seed=1, limit=3)

    assert len(limited_rows) == 3


def test_generate_stops_after_repeated_provider_errors(monkeypatch):
    chunks = [TextChunk(PASSAGE + " filler" * 50, {"kind": "pdf", "page": index}) for index in range(30)]
    failing = FakeChatProvider([], fail_with="The model provider is unavailable.")
    monkeypatch.setattr(generate_candidates, "get_chat_provider", lambda model: failing)

    with pytest.raises(generate_candidates.GenerationStopped):
        generate({"Phillips_curve.pdf": chunks}, HAIKU, seed=1, limit=None)

    assert len(failing.requests) == generate_candidates.MAX_ERRORS_IN_A_ROW
