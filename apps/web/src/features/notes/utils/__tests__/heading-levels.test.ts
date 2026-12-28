import { makeNote } from "@/testing/mocks/handlers";

import { findLevelChanges, findNewPlaces } from "../heading-levels";
import { toOutline } from "../outline";

function note(id: string, parentId: string | null = null) {
  return makeNote({ id, title: id, parent_id: parentId });
}

const rows = toOutline([
  note("storage"),
  note("indexes", "storage"),
  note("hash", "indexes"),
  note("buckets", "hash"),
  note("scaling"),
]);

test("a new section can take the level of anything above it, or one deeper", () => {
  expect(findNewPlaces(rows, "indexes")).toEqual([
    { level: 1, parentId: null, afterId: "storage" },
    { level: 2, parentId: "storage", afterId: "indexes" },
    { level: 3, parentId: "indexes", afterId: null },
  ]);
  expect(findNewPlaces(rows, "buckets").map((place) => place.level)).toEqual([1, 2, 3, 4]);
});

test("the first section is a heading 1", () => {
  expect(findNewPlaces([], null)).toEqual([{ level: 1, parentId: null, afterId: null }]);
});

test("a section only changes to levels that keep it where it is", () => {
  expect(findLevelChanges(rows, "scaling").map((place) => place.depth)).toEqual([1, 2, 3, 4]);
  expect(findLevelChanges(rows, "storage").map((place) => place.depth)).toEqual([1]);
  expect(findLevelChanges(rows, "hash").map((place) => place.depth)).toEqual([1, 2, 3]);
});
