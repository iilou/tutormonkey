from io import BytesIO

from pptx import Presentation

TITLE_ONLY_LAYOUT = 5


def make_deck(slides: list[tuple[str, str | None]], hidden: frozenset[int] = frozenset()) -> bytes:
    presentation = Presentation()
    layout = presentation.slide_layouts[TITLE_ONLY_LAYOUT]
    for slide_number, (body, notes) in enumerate(slides, start=1):
        slide = presentation.slides.add_slide(layout)
        slide.shapes.title.text = body
        if notes is not None:
            slide.notes_slide.notes_text_frame.text = notes
        if slide_number in hidden:
            slide._element.set("show", "0")
    return save_deck(presentation)


def save_deck(presentation) -> bytes:
    output = BytesIO()
    presentation.save(output)
    return output.getvalue()
