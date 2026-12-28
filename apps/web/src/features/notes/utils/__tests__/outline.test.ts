import { makeNote } from "@/testing/mocks/handlers";
import type { Note } from "@/types/api";

import { findDropPlace } from "../drop-place";
import {
  describePlace,
  findPlace,
  findPossibleParents,
  hideCollapsed,
  moveInOutline,
  searchOutline,
  toOutline,
} from "../outline";

function note(id: string, parentId: string | null = null) {
  return makeNote({ id, title: id, parent_id: parentId });
}

const notes = [
  note("storage"),
  note("indexes", "storage"),
  note("hash", "indexes"),
  note("trees", "indexes"),
  note("logs", "storage"),
  note("scaling"),
];
const rows = toOutline(notes);

function show(list: Note[]) {
  return toOutline(list).map((row) => "-".repeat(row.depth) + row.note.title);
}

test("works out depth and path from parents", () => {
  expect(show(notes)).toEqual(["-storage", "--indexes", "---hash", "---trees", "--logs", "-scaling"]);
  expect(rows[2].path).toEqual(["storage", "indexes", "hash"]);
  expect(describePlace("Moved", rows[2])).toBe("Moved to storage › indexes › hash.");
  expect(describePlace("Moved", rows[5])).toBe("Moved to the top level as “scaling”.");
});

test("hides everything under a collapsed section", () => {
  const shown = hideCollapsed(rows, new Set(["storage"])).map((row) => row.note.id);
  expect(shown).toEqual(["storage", "scaling"]);
});

test("search ignores case and outer spaces", () => {
  expect(searchOutline(rows, " HASH ").map((row) => row.note.id)).toEqual(["hash"]);
});

test("a move takes everything inside along, and its old place puts it back", () => {
  const oldPlace = findPlace(rows, "indexes");
  const moved = moveInOutline(notes, "indexes", { parentId: "scaling", beforeId: null });

  expect(show(moved)).toEqual(["-storage", "--logs", "-scaling", "--indexes", "---hash", "---trees"]);
  expect(moveInOutline(moved, "indexes", oldPlace)).toEqual(notes);
});

test("a move to a place that is gone changes nothing", () => {
  expect(moveInOutline(notes, "hash", { parentId: "gone", beforeId: null })).toEqual(notes);
  expect(moveInOutline(notes, "hash", { parentId: null, beforeId: "gone" })).toEqual(notes);
});

test("offers only parents outside the section with room for its levels", () => {
  const deep = toOutline([...notes, note("one"), note("two", "one"), note("three", "two"), note("four", "three")]);

  expect(findPossibleParents(deep, "indexes").map((row) => row.note.id)).toEqual([
    "storage",
    "logs",
    "scaling",
    "one",
    "two",
  ]);
});

describe("dropping", () => {
  const withoutBranch = rows.filter((row) => !["hash", "trees"].includes(row.note.id));

  function drop(noteId: string, overId: string, levelsMoved: number, branchLevels = 1, list = rows) {
    return findDropPlace({ rows: list, noteId, overId, levelsMoved, branchLevels });
  }

  test("moving sideways changes the level", () => {
    expect(drop("scaling", "scaling", 1)).toEqual({ depth: 2, parentId: "storage", beforeId: null });
    expect(drop("scaling", "scaling", 9)).toEqual({ depth: 3, parentId: "logs", beforeId: null });
    expect(drop("logs", "logs", -1)).toEqual({ depth: 1, parentId: null, beforeId: "scaling" });
  });

  test("a place between siblings keeps their level", () => {
    expect(drop("scaling", "trees", 0)).toEqual({ depth: 3, parentId: "indexes", beforeId: "trees" });
    expect(drop("scaling", "storage", 3)).toEqual({ depth: 1, parentId: null, beforeId: "storage" });
  });

  test("a section with levels inside can’t go past level 4", () => {
    const deep = toOutline([note("one"), note("two", "one"), note("three", "two"), note("wide")]);
    expect(drop("wide", "wide", 9, 2, deep)?.depth).toBe(3);
    expect(drop("wide", "three", 0, 3, deep)).toBeNull();
  });

  test("a section moves with its branch hidden", () => {
    expect(drop("indexes", "scaling", 0, 2, withoutBranch)).toEqual({
      depth: 2,
      parentId: "scaling",
      beforeId: null,
    });
  });
});
