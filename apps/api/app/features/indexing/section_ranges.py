from dataclasses import dataclass

from app.features.indexing.outline import OutlineEntry


@dataclass(frozen=True)
class SectionDraft:
    position: int
    parent_position: int | None
    level: int
    title: str
    start_page: int
    end_page: int


def build_sections(entries: list[OutlineEntry], page_count: int) -> list[SectionDraft]:
    parents = find_parents(entries)
    end_pages = [own_end_page(entries, position, page_count) for position in range(len(entries))]
    for position in reversed(range(len(entries))):
        parent = parents[position]
        if parent is not None:
            end_pages[parent] = max(end_pages[parent], end_pages[position])

    return [
        SectionDraft(
            position=position,
            parent_position=parents[position],
            level=entry.level,
            title=entry.title,
            start_page=entry.page,
            end_page=end_pages[position],
        )
        for position, entry in enumerate(entries)
    ]


def find_parents(entries: list[OutlineEntry]) -> list[int | None]:
    parents = []
    for position, entry in enumerate(entries):
        parent = None
        for earlier in reversed(range(position)):
            if entries[earlier].level < entry.level:
                parent = earlier
                break
        parents.append(parent)
    return parents


def pages_in_order(entries: list[OutlineEntry]) -> bool:
    pages = [entry.page for entry in entries]
    return pages == sorted(pages)


def own_end_page(entries: list[OutlineEntry], position: int, page_count: int) -> int:
    entry = entries[position]
    for following in entries[position + 1 :]:
        if following.level <= entry.level:
            return max(entry.page, following.page - 1)
    return page_count
