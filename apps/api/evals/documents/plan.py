from dataclasses import dataclass
from enum import StrEnum

BOOK_FILE = "Concepts-of-Biology-1st-Canadian-Edition-1514999610.pdf"
NOTICE = "Download this book for free at http://open.bccampus.ca"


class Kind(StrEnum):
    CLEAN = "clean"
    SCANNED = "scanned"
    DISTORTED = "distorted"
    COLUMNS = "columns"


@dataclass(frozen=True)
class Chapter:
    file_name: str
    title: str
    kind: Kind
    first_page: int
    last_page: int
    blanked: tuple[tuple[int, int], ...]


@dataclass(frozen=True)
class Deck:
    file_name: str
    source: str
    blanked: tuple[int, ...] = ()
    videos: tuple[int, ...] = ()


SOURCE_HASHES = {
    BOOK_FILE: "7371ca28da5709007907f92cfcdc0546b3e6f66a4537ff6cdccbafcca0bdf655",
    "OpenStax_BiologyNonMajors_CH02_final.pptx": "6a23598028cc7aa6780393797365063d9a648890a1e60468a842b382f3f835c7",
    "OpenStax_BiologyNonMajors_CH03_Final.pptx": "2de3be6bcb98e0f708740d42fb61efa189ff70b47c9ecf9266faf44a93e19ad0",
    "OpenStax_BiologyNonMajors_CH07_final.pptx": "542877add1254b156d4c6e1be487a055faf9f03858fb204e94c891d30361454b",
}

CHAPTERS = (
    Chapter(
        file_name="04-how-cells-obtain-energy.pdf",
        title="Chapter 4: How Cells Obtain Energy",
        kind=Kind.CLEAN,
        first_page=150,
        last_page=193,
        blanked=((157, 0), (160, 0), (162, 0), (187, 1)),
    ),
    Chapter(
        file_name="05-photosynthesis.pdf",
        title="Chapter 5: Photosynthesis",
        kind=Kind.DISTORTED,
        first_page=195,
        last_page=221,
        blanked=((197, 0), (206, 1), (216, 1)),
    ),
    Chapter(
        file_name="06-reproduction-at-the-cellular-level.pdf",
        title="Chapter 6: Reproduction at the Cellular Level",
        kind=Kind.CLEAN,
        first_page=224,
        last_page=249,
        blanked=((233, 0), (237, 0)),
    ),
    Chapter(
        file_name="08-patterns-of-inheritance.pdf",
        title="Chapter 8: Patterns of Inheritance",
        kind=Kind.CLEAN,
        first_page=283,
        last_page=321,
        blanked=((290, 1), (296, 0), (315, 0), (317, 0)),
    ),
    Chapter(
        file_name="09-molecular-biology.pdf",
        title="Chapter 9: Molecular Biology",
        kind=Kind.SCANNED,
        first_page=324,
        last_page=367,
        blanked=((332, 1), (342, 0), (359, 0)),
    ),
    Chapter(
        file_name="10-biotechnology.pdf",
        title="Chapter 10: Biotechnology",
        kind=Kind.COLUMNS,
        first_page=369,
        last_page=402,
        blanked=((379, 0), (383, 0), (392, 0)),
    ),
    Chapter(
        file_name="13-animal-reproduction.pdf",
        title="Chapter 13: Animal Reproduction and Development",
        kind=Kind.CLEAN,
        first_page=536,
        last_page=569,
        blanked=((539, 1), (549, 0), (558, 1), (565, 0)),
    ),
)

DECKS = (
    Deck(
        file_name="02-chemistry-of-life.pptx",
        source="OpenStax_BiologyNonMajors_CH02_final.pptx",
        blanked=(5, 7, 12, 56),
    ),
    Deck(
        file_name="03-cell-structure.pptx",
        source="OpenStax_BiologyNonMajors_CH03_Final.pptx",
        videos=(25,),
    ),
    Deck(
        file_name="07-cellular-basis-of-inheritance.pptx",
        source="OpenStax_BiologyNonMajors_CH07_final.pptx",
        blanked=(27,),
    ),
)
