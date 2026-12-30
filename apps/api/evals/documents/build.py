import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from pypdf import PdfReader

from evals.documents.blocks import read_blocks
from evals.documents.book import take_chapter
from evals.documents.columns import draw_columns
from evals.documents.plan import BOOK_FILE, CHAPTERS, DECKS, SOURCE_HASHES, Chapter, Kind
from evals.documents.scans import scan, scan_distorted
from evals.documents.slides import clean_deck

OUTPUT_DIRECTORY = Path(__file__).resolve().parents[1] / "data" / "documents"


def main() -> None:
    parser = argparse.ArgumentParser(description="Builds the ten test documents from the downloaded book and slides.")
    parser.add_argument("sources", type=Path, help="folder with the downloaded book and slide decks")
    parser.add_argument("--output", type=Path, default=OUTPUT_DIRECTORY)
    arguments = parser.parse_args()
    arguments.output.mkdir(parents=True, exist_ok=True)

    book = PdfReader(BytesIO(read_source(arguments.sources, BOOK_FILE)))
    for chapter in CHAPTERS:
        save(arguments.output / chapter.file_name, build_chapter(book, chapter))
    for deck in DECKS:
        save(arguments.output / deck.file_name, clean_deck(read_source(arguments.sources, deck.source), deck))


def read_source(folder: Path, file_name: str) -> bytes:
    data = (folder / file_name).read_bytes()
    if sha256(data).hexdigest() != SOURCE_HASHES[file_name]:
        raise SystemExit(f"{file_name} is not the version these documents were made from.")
    return data


def build_chapter(book: PdfReader, chapter: Chapter) -> bytes:
    pdf = take_chapter(book, chapter)
    match chapter.kind:
        case Kind.CLEAN:
            return pdf
        case Kind.SCANNED:
            return scan(pdf, chapter.title)
        case Kind.DISTORTED:
            return scan_distorted(pdf, chapter.title)
        case Kind.COLUMNS:
            return draw_columns(read_blocks(pdf), chapter.title)


def save(path: Path, data: bytes) -> None:
    path.write_bytes(data)
    print(f"{path.name}: {len(data) / 1_000_000:.1f} MB")
