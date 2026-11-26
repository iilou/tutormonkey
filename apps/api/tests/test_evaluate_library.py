from dataclasses import replace
from uuid import uuid4

import pytest

from app.evaluate_library import ABSTAIN, EVALS, Corpus, load_cases, matches, run_case, span
from app.integrations.chat_provider import ProviderFinished, TextDelta
from app.schemas.reader_context import TextSource
from app.schemas.retrieval import EvidencePassage
from app.services.document_extraction import extract_chunks
from app.services.retrieval import reciprocal_rank_fusion, rerank_by_local_coverage


def test_gold_spans_match_the_versioned_corpus_and_fit_shared_chunks():
    corpus = Corpus.model_validate_json((EVALS / "library-v1-corpus.json").read_bytes())
    cases = load_cases(corpus, (EVALS / "library-v1.jsonl").read_bytes())
    assert len(cases) == 6
    for case in cases:
        for fact in case.facts:
            body = corpus.documents[fact.document]
            gold = span(body, fact.quote)
            indexed = extract_chunks(body.encode(), "text")
            assert any(chunk.location.start <= gold.start and chunk.location.end >= gold.end for chunk in indexed)
    assert not matches("It is channel 117.", ("17",))


def test_fusion_favors_passages_present_in_both_lists_and_reranks_locally():
    first = EvidencePassage(uuid4(), uuid4(), uuid4(), "first", TextSource(kind="text", start=0, end=1), "valve", 1)
    second = replace(first, chunk_id=uuid4(), content="valve water control")
    third = replace(first, chunk_id=uuid4(), content="pump")
    fused = reciprocal_rank_fusion([first, second], [third, first])
    assert fused[0].chunk_id == first.chunk_id
    assert [row.chunk_id for row in rerank_by_local_coverage("Which valve controls water?", fused)][:2] == [
        second.chunk_id, first.chunk_id,
    ]


@pytest.mark.anyio
async def test_no_rag_uses_a_fixed_abstention_prompt_without_retrieval():
    corpus = Corpus.model_validate_json((EVALS / "library-v1-corpus.json").read_bytes())
    case = load_cases(corpus, (EVALS / "library-v1.jsonl").read_bytes())[-1]

    class AbstainingProvider:
        async def stream(self, request):
            assert '"library_evidence":[]' in request.messages[0].content
            assert ABSTAIN in request.instructions
            yield TextDelta(ABSTAIN)
            yield ProviderFinished("completed")

    row = await run_case(None, uuid4(), corpus, case, "no-rag", AbstainingProvider())
    assert row["correct"]
    assert row["abstained"]
    assert row["recall"] is None
    assert row["estimated_cost_usd"] is None
