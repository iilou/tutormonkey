from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.opc.constants import RELATIONSHIP_TYPE
from pptx.oxml.ns import qn
from pptx.slide import Slide

from evals.documents.plan import Deck

FIXED_DATE = (2015, 8, 5, 0, 0, 0)


def clean_deck(data: bytes, deck: Deck) -> bytes:
    presentation = Presentation(BytesIO(data))
    for slide_number in deck.blanked:
        blank_pictures(presentation.slides[slide_number - 1])
    for slide_number in deck.videos:
        remove_videos(presentation.slides[slide_number - 1])
    output = BytesIO()
    presentation.save(output)
    return with_fixed_dates(output.getvalue())


def blank_pictures(slide: Slide) -> None:
    for relationship in slide.part.rels.values():
        if relationship.reltype == RELATIONSHIP_TYPE.IMAGE:
            part = relationship.target_part
            picture = Image.open(BytesIO(part.blob))
            white = BytesIO()
            Image.new("L", picture.size, 255).save(white, picture.format)
            part.blob = white.getvalue()


def remove_videos(slide: Slide) -> None:
    for shape in list(slide.shapes):
        if shape.shape_type == MSO_SHAPE_TYPE.MEDIA:
            shape._element.getparent().remove(shape._element)
    for timing in slide._element.findall(qn("p:timing")):
        slide._element.remove(timing)
    used = slide._element.xpath("//@r:id | //@r:embed | //@r:link")
    kept = {RELATIONSHIP_TYPE.SLIDE_LAYOUT, RELATIONSHIP_TYPE.NOTES_SLIDE}
    for relationship_id, relationship in list(slide.part.rels.items()):
        if relationship.reltype not in kept and relationship_id not in used:
            slide.part.rels.pop(relationship_id)


def with_fixed_dates(data: bytes) -> bytes:
    output = BytesIO()
    with ZipFile(BytesIO(data)) as source, ZipFile(output, "w") as target:
        for name in source.namelist():
            entry = ZipInfo(name, FIXED_DATE)
            entry.compress_type = ZIP_DEFLATED
            entry.create_system = 0
            target.writestr(entry, source.read(name))
    return output.getvalue()
