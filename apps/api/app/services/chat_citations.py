import re

from app.schemas.citation import Citation

MAX_MARKER_LENGTH = 32
SOURCE_ID = re.compile(r"S[0-9]+")
PARTIAL_SOURCE = re.compile(r"(?:S[0-9]*\]?)?")


class CitationFilter:
    def __init__(self, sources: tuple[Citation, ...]) -> None:
        self.sources = {source.source_id: source for source in sources}
        self.cited: dict[str, Citation] = {}
        self.pending = ""

    def feed(self, text: str, *, final: bool = False) -> str:
        remaining = self.pending + text
        self.pending = ""
        output = []
        while remaining:
            start = remaining.find("[[")
            if start < 0:
                if not final and remaining.endswith("["):
                    self.pending = "["
                    remaining = remaining[:-1]
                output.append(remaining)
                break

            output.append(remaining[:start])
            remaining = remaining[start + 2:]
            end = remaining.find("]]")
            next_marker = remaining.find("[[")
            if next_marker >= 0 and (end < 0 or next_marker < end):
                remaining = remaining[next_marker:]
            elif end >= 0:
                source_id = remaining[:end]
                source = self.sources.get(source_id)
                if source is not None:
                    self.cited[source.source_id] = source
                    output.append(f"[{source.source_id}]")
                elif not SOURCE_ID.fullmatch(source_id):
                    output.append("[[" + remaining[:end + 2])
                remaining = remaining[end + 2:]
            elif len(remaining) <= MAX_MARKER_LENGTH and PARTIAL_SOURCE.fullmatch(remaining):
                if not final:
                    self.pending = "[[" + remaining
                break
            else:
                output.append("[[")
        return "".join(output)
