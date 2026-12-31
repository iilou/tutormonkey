import math

import pytest

from evals.questions.cases import Evidence, Figure, Question, Quote
from evals.retrieval.matching import holds
from evals.retrieval.results import Passage
from evals.retrieval.scores import SearchScores, score_search
from evals.tests.conftest import CELLS, DECK, make_question

INSULIN = "The bacterium produces the insulin, which is then purified for human use."
MIXED_COLUMNS = """gene that produces insulin in humans, different organisms.
technology. The bacterium produces the Mapping Genomes
insulin, which is then purified for human
use. Before there was genetically Genome mapping is the process of finding"""
OTHER = "Glucose is a sugar with six carbon atoms."


def quote(text: str, page: int = 1, document: str = CELLS) -> Quote:
    return Quote(document=document, page=page, quote=text)


def passage(text: str, page: int = 1, document: str = CELLS, is_figure: bool = False) -> Passage:
    return Passage(document=document, page=page, text=text, is_figure=is_figure)


def ask(facts: list[list[Evidence]], supporting: list[Evidence] | None = None) -> Question:
    question = make_question("q", "multi_hop", CELLS, "What?", [])
    return Question.model_validate(question).model_copy(update={"facts": facts, "supporting": supporting or []})


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        (f"First. {INSULIN.upper()} Last.", True),
        (MIXED_COLUMNS, True),
        ("The bacteriurn produces the insulin, whichis then purified for human use.", False),
        ("The bacteriurn produces the insulin, which is then purified for human use.", True),
        ("The bacterium produces the insulin, which", False),
        ("Human use of purified insulin which is then produced for the bacterium", False),
        (OTHER, False),
    ],
)
def test_a_quote_is_matched_by_its_words_in_order(text, expected):
    assert holds(passage(text), quote(INSULIN)) is expected


def test_the_same_words_on_another_page_or_document_do_not_match():
    assert not holds(passage(INSULIN, page=2), quote(INSULIN))
    assert not holds(passage(INSULIN, document=DECK), quote(INSULIN))


@pytest.mark.parametrize(
    ("text", "is_figure", "number", "expected"),
    [
        ("Figure 4.19 The chain.\nIn the picture: Four complexes.", True, "4.19", True),
        ("Figure 4.19 The chain.", True, "4.19", True),
        ("Figure 4.18 A mitochondrion.", True, "4.19", False),
        ("In the picture: Four complexes.", True, "4.19", True),
        ("Water is polar.\nIn the picture: A molecule.", True, None, True),
        ("Figure 4.19 The chain. Electrons pass along it.", False, "4.19", False),
    ],
)
def test_a_figure_is_matched_by_its_own_passage(text, is_figure, number, expected):
    figure = Figure(document=CELLS, page=1, figure=number)

    assert holds(passage(text, is_figure=is_figure), figure) is expected


def test_both_facts_are_needed_for_a_hit():
    question = ask([[quote("Glycolysis splits glucose.")], [quote("Fermentation makes lactate.", page=2)]])
    first = passage("Glycolysis splits glucose.")
    second = passage("Fermentation makes lactate.", page=2)

    assert not score_search(question, [first, first]).hit
    assert score_search(question, [first, passage(OTHER), second]).hit


def test_any_piece_of_evidence_covers_a_fact():
    question = ask([[quote("Glycolysis splits glucose."), quote("Fermentation makes lactate.", page=2)]])

    assert score_search(question, [passage("Fermentation makes lactate.", page=2)]) == SearchScores(
        hit=True, mrr=1, precision=0.2, ndcg=1
    )


def test_mrr_is_the_rank_of_the_first_fact_and_supporting_evidence_does_not_count():
    question = ask([[quote("Glycolysis splits glucose.")]], [quote("Glucose is a sugar", page=2)])
    passages = [passage(OTHER, page=2), passage(OTHER), passage("Glycolysis splits glucose.")]

    scores = score_search(question, passages)

    assert scores.mrr == pytest.approx(1 / 3)
    assert scores.precision == pytest.approx(2 / 5)
    assert scores.ndcg == pytest.approx((1 + 2 / math.log2(4)) / (2 + 1 / math.log2(3)))


def test_a_repeated_fact_is_credited_once_in_ndcg():
    question = ask([[quote("Glycolysis splits glucose.")], [quote("Fermentation makes lactate.", page=2)]])
    first = passage("Glycolysis splits glucose.")

    once = score_search(question, [first])
    twice = score_search(question, [first, first])

    assert twice.ndcg == once.ndcg == pytest.approx(2 / (2 + 2 / math.log2(3)))
    assert (once.precision, twice.precision) == (0.2, 0.4)


def test_a_passage_holding_two_facts_earns_both_and_stays_at_one():
    question = ask([[quote("Glycolysis splits glucose.")], [quote("Fermentation makes lactate.")]])

    scores = score_search(question, [passage("Glycolysis splits glucose. Fermentation makes lactate.")])

    assert scores == SearchScores(hit=True, mrr=1, precision=0.2, ndcg=1)


def test_only_the_first_five_passages_count():
    question = ask([[quote("Glycolysis splits glucose.")]])

    scores = score_search(question, [passage(OTHER)] * 5 + [passage("Glycolysis splits glucose.")])

    assert scores == SearchScores(hit=False, mrr=0, precision=0, ndcg=0)


def test_no_passages_score_zero():
    question = ask([[quote("Glycolysis splits glucose.")]])

    assert score_search(question, []) == SearchScores(hit=False, mrr=0, precision=0, ndcg=0)
