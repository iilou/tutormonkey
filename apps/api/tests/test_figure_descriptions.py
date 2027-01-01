import json
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.core.ai.chat.models import CHAT_MODELS, find_cheapest_image_model
from app.core.models import AiUsage, Chunk
from app.features.indexing import descriptions
from app.features.indexing.descriptions import FIGURES_AT_ONCE, MAX_DESCRIPTION, MAX_FIGURES
from app.features.indexing.parsers.pages import FigureBlock, Page, TableBlock, TextBlock
from app.features.indexing.parsers.registry import PARSERS
from app.features.indexing.service import index_document
from tests.fakes import FakeChatProvider, fake_indexing_ai
from tests.test_credits import FULL, credits_of, set_credits
from tests.test_indexing import add_document

LUNA = next(model for model in CHAT_MODELS if model.id == "gpt-6-luna")
CALL_COST = LUNA.cost(100, 20)


def make_figure(number: int) -> FigureBlock:
    return FigureBlock(f"1.{number}", f"Caption {number}", f"picture {number}".encode())


@pytest.fixture
def index(session, create_user, fake_storage, test_settings, monkeypatch):
    user_id, _ = create_user()
    fake_storage["key"] = b"file"
    monkeypatch.setitem(PARSERS["pdf"], "fake", lambda data: index.pages)
    monkeypatch.setattr(test_settings, "pdf_parser", "fake")
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(10))
    document = add_document(session, user_id, "key", size=4)

    class Index:
        pages: list[Page] = []

        def __call__(self, figures: list[FigureBlock], describer: FakeChatProvider | None) -> list[str]:
            table = TableBlock("Name", ["Glucose"])
            self.pages = [Page(1, [TextBlock("Text"), table, *figures])]
            index_document(session, document, fake_indexing_ai(describer=describer, image_model=LUNA))
            assert document.index_status == "ready"
            query = select(Chunk).where(Chunk.document_id == document.id).order_by(Chunk.chunk_index)
            chunks = list(session.scalars(query))
            assert [chunk.text for chunk in chunks[:2]] == ["Text", "Name\nGlucose"]
            assert [chunk.figure_number for chunk in chunks[2:]] == [figure.number for figure in figures]
            return [chunk.text for chunk in chunks[2:]]

    index = Index()
    index.user_id = user_id
    return index


def test_each_figure_is_described_from_its_picture_and_caption(index):
    describer = FakeChatProvider(["Two  bases ", "joined."])

    texts = index([make_figure(1), make_figure(2)], describer)

    assert texts == [
        "Figure 1.1 Caption 1\nIn the picture: Two bases joined.",
        "Figure 1.2 Caption 2\nIn the picture: Two bases joined.",
    ]
    sent = {request.messages[0].picture: json.loads(request.messages[0].content) for request in describer.requests}
    assert sent == {
        b"picture 1": {"number": "1.1", "caption": "Caption 1"},
        b"picture 2": {"number": "1.2", "caption": "Caption 2"},
    }


def test_descriptions_are_charged_to_indexing_credit(index, session):
    index([make_figure(1), make_figure(2)], FakeChatProvider(["Fine."]))

    assert credits_of(session, index.user_id) == (FULL, FULL - 2 * CALL_COST)
    usage = session.scalars(select(AiUsage).where(AiUsage.kind == "chat")).all()
    assert [(row.model, row.cost) for row in usage] == [("gpt-6-luna", CALL_COST)] * 2


def test_a_failed_description_leaves_the_number_and_caption(index):
    assert index([make_figure(1)], FakeChatProvider(["Half a"], fail_with="Down.")) == ["Figure 1.1 Caption 1"]


def test_an_outage_stops_after_the_first_batch(index):
    describer = FakeChatProvider([], fail_with="Down.")
    figures = [make_figure(number) for number in range(FIGURES_AT_ONCE * 3)]

    assert index(figures, describer) == [f"Figure {figure.number} {figure.caption}" for figure in figures]
    assert len(describer.requests) == FIGURES_AT_ONCE


def test_credit_that_runs_out_partway_leaves_the_rest_with_captions(index, session):
    set_credits(session, index.user_id, embedding="0.000001")
    describer = FakeChatProvider(["Fine."])
    figures = [make_figure(number) for number in range(FIGURES_AT_ONCE + 2)]

    texts = index(figures, describer)

    assert len(describer.requests) == FIGURES_AT_ONCE
    assert ["In the picture" in text for text in texts] == [True] * FIGURES_AT_ONCE + [False] * 2


def test_without_an_image_model_only_captions_are_used(index):
    assert index([make_figure(1)], None) == ["Figure 1.1 Caption 1"]


def test_only_the_first_figures_in_page_order_are_described(index, monkeypatch):
    assert MAX_FIGURES == 300
    monkeypatch.setattr(descriptions, "MAX_FIGURES", 3)
    describer = FakeChatProvider(["Fine."])

    texts = index([make_figure(number) for number in range(5)], describer)

    assert ["In the picture" in text for text in texts] == [True, True, True, False, False]
    assert len(describer.requests) == 3


def test_a_long_description_is_cut(index):
    [text] = index([make_figure(1)], FakeChatProvider(["x" * 2000], hit_output_limit=True))

    assert text.endswith("In the picture: " + "x" * MAX_DESCRIPTION)


def test_the_same_figure_is_described_once(index):
    describer = FakeChatProvider(["Fine."])

    texts = index([make_figure(1), make_figure(1)], describer)

    assert texts == ["Figure 1.1 Caption 1\nIn the picture: Fine."] * 2
    assert len(describer.requests) == 1


def test_the_image_model_is_the_cheapest_hosted_one_that_reads_images(test_settings, monkeypatch):
    assert find_cheapest_image_model() is None

    monkeypatch.setattr(test_settings, "global_daily_limit_usd", 1)
    monkeypatch.setattr(test_settings, "anthropic_api_key", "key")
    assert find_cheapest_image_model().id == "claude-haiku-5-5"

    monkeypatch.setattr(test_settings, "openai_api_key", "key")
    assert find_cheapest_image_model().id == "gpt-6-luna"
