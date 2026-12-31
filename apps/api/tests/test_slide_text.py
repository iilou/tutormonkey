import pytest
from pptx import Presentation
from pptx.oxml.ns import qn
from pptx.util import Inches

from app.features.indexing.errors import IndexingError
from app.features.indexing.parsers import python_pptx
from app.features.indexing.parsers.pages import Page, TextBlock
from app.features.indexing.parsers.python_pptx import parse_slides
from tests.decks import TITLE_ONLY_LAYOUT, make_deck, save_deck

BLANK_LAYOUT = 6


def test_slide_text_comes_in_order():
    deck = make_deck([("One", None), ("Two", None)])

    assert parse_slides(deck) == [Page(1, [TextBlock("One")]), Page(2, [TextBlock("Two")])]


def test_grouped_shapes_and_tables_are_read():
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[BLANK_LAYOUT])
    group = slide.shapes.add_group_shape()
    group.shapes.add_textbox(Inches(1), Inches(1), Inches(2), Inches(1)).text_frame.text = "Grouped one"
    group.shapes.add_textbox(Inches(1), Inches(2), Inches(2), Inches(1)).text_frame.text = "Grouped two"
    table = slide.shapes.add_table(2, 2, Inches(4), Inches(1), Inches(4), Inches(2)).table
    table.cell(0, 0).text = "Cell A"
    table.cell(1, 1).text = "Cell D"

    text = parse_slides(save_deck(presentation))[0].text

    assert "Grouped one" in text
    assert "Grouped two" in text
    assert "Cell A" in text
    assert "Cell D" in text


def test_notes_follow_the_slide_text():
    deck = make_deck([("Body", "Say this")])

    assert parse_slides(deck)[0].text == "Body\n\nNotes:\nSay this"


def test_blank_notes_add_nothing():
    deck = make_deck([("Body", "   ")])

    assert parse_slides(deck)[0].text == "Body"


def test_slide_without_text_keeps_its_number():
    deck = make_deck([("", None), ("Two", None)])

    assert parse_slides(deck) == [Page(1, []), Page(2, [TextBlock("Two")])]


def test_slides_follow_presentation_order():
    presentation = Presentation()
    for body in ("First", "Second", "Third"):
        slide = presentation.slides.add_slide(presentation.slide_layouts[TITLE_ONLY_LAYOUT])
        slide.shapes.title.text = body
    slide_list = presentation.slides._sldIdLst
    third = slide_list[2]
    slide_list.remove(third)
    slide_list.insert(0, third)

    assert [page.text for page in parse_slides(save_deck(presentation))] == ["Third", "First", "Second"]


def test_unreadable_deck_cannot_be_indexed():
    with pytest.raises(IndexingError, match="The text in this presentation couldn't be read."):
        parse_slides(b"PK\x03\x04garbage")


def test_slide_with_too_much_text_cannot_be_indexed(monkeypatch):
    monkeypatch.setattr(python_pptx, "MAX_SLIDE_TEXT", 5)

    with pytest.raises(IndexingError, match="Slide 1 has too much text to index."):
        parse_slides(make_deck([("Far too long", None)]))


def test_shape_without_geometry_is_skipped_not_fatal():
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[TITLE_ONLY_LAYOUT])
    slide.shapes.title.text = "Kept"
    odd_shape = slide.shapes.add_shape(1, Inches(1), Inches(1), Inches(1), Inches(1))
    odd_shape.text_frame.text = "Odd"
    geometry = odd_shape._element.spPr.find(qn("a:prstGeom"))
    odd_shape._element.spPr.remove(geometry)

    text = parse_slides(save_deck(presentation))[0].text

    assert "Kept" in text
    assert "Odd" in text
