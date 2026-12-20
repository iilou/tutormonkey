from app.features.indexing.outline import OutlineEntry
from app.features.indexing.section_ranges import SectionDraft, build_sections, find_parents, pages_in_order


def entries_of(*levels_and_pages: tuple[int, int]) -> list[OutlineEntry]:
    return [OutlineEntry(level, f"Section {position}", page) for position, (level, page) in enumerate(levels_and_pages)]


def test_section_ends_before_next_same_or_higher_level_entry():
    sections = build_sections(entries_of((1, 1), (2, 2), (2, 5), (1, 9)), 12)

    assert [section.end_page for section in sections] == [8, 4, 8, 12]


def test_last_section_runs_to_end_of_book():
    sections = build_sections(entries_of((1, 1), (1, 30)), 412)

    assert sections[-1].end_page == 412


def test_siblings_sharing_a_start_page_share_that_page():
    sections = build_sections(entries_of((1, 10), (1, 10), (1, 14)), 20)

    assert [(section.start_page, section.end_page) for section in sections] == [(10, 10), (10, 13), (14, 20)]


def test_drafts_carry_position_parent_level_and_title():
    sections = build_sections(entries_of((1, 1), (2, 2)), 5)

    assert sections == [
        SectionDraft(position=0, parent_position=None, level=1, title="Section 0", start_page=1, end_page=5),
        SectionDraft(position=1, parent_position=0, level=2, title="Section 1", start_page=2, end_page=5),
    ]


def test_parents_point_to_nearest_shallower_entry():
    assert find_parents(entries_of((1, 1), (2, 1), (3, 1), (2, 2), (1, 3))) == [None, 0, 1, 0, None]
    assert find_parents(entries_of((2, 1), (1, 2))) == [None, None]


def test_pages_going_backwards_anywhere_are_detected():
    assert pages_in_order(entries_of((1, 9), (1, 3))) is False
    assert pages_in_order(entries_of((1, 1), (2, 6), (2, 4))) is False
    assert pages_in_order(entries_of((1, 10), (2, 50), (1, 30))) is False
    assert pages_in_order(entries_of((1, 10), (2, 5), (1, 30))) is False


def test_pages_in_outline_order_pass_including_shared_pages():
    assert pages_in_order(entries_of((1, 1), (2, 2), (2, 2), (1, 5), (2, 6))) is True


def test_ranges_are_contiguous_and_never_overlap_more_than_a_boundary_page():
    entries = entries_of((1, 1), (2, 1), (3, 2), (3, 2), (2, 6), (1, 11), (2, 11), (2, 15), (1, 15), (1, 30))

    sections = build_sections(entries, 40)

    start_pages = [section.start_page for section in sections]
    assert start_pages == sorted(start_pages)
    assert all(section.end_page >= section.start_page for section in sections)
    for parent_position in {section.parent_position for section in sections}:
        siblings = [section for section in sections if section.parent_position == parent_position]
        for previous, following in zip(siblings, siblings[1:], strict=False):
            assert following.start_page >= previous.end_page
            assert following.start_page <= previous.end_page + 1


def test_children_stay_inside_their_parent():
    entries = entries_of((1, 1), (1, 11), (2, 11), (2, 15), (1, 15), (1, 30))

    sections = build_sections(entries, 40)

    for section in sections:
        if section.parent_position is not None:
            parent = sections[section.parent_position]
            assert parent.start_page <= section.start_page
            assert section.end_page <= parent.end_page
    assert (sections[1].start_page, sections[1].end_page) == (11, 15)
