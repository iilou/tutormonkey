import type { DocumentSection } from "@/types/api";

import { findCurrentPath } from "../utils/current-section";

function section(id: string, start: number, end: number, children: DocumentSection[] = []): DocumentSection {
  return { id, title: id, level: 1, start_page: start, end_page: end, children };
}

const SECTIONS = [
  section("vectors", 3, 10, [section("dot", 4, 6, [section("angles", 5, 6)]), section("cross", 7, 10)]),
  section("matrices", 10, 20),
];

test("finds the deepest section containing the page", () => {
  expect(findCurrentPath(SECTIONS, 5)).toEqual(["vectors", "dot", "angles"]);
  expect(findCurrentPath(SECTIONS, 3)).toEqual(["vectors"]);
});

test("prefers the later sibling on a shared boundary page", () => {
  expect(findCurrentPath(SECTIONS, 10)).toEqual(["matrices"]);
});

test("returns an empty path before the first section", () => {
  expect(findCurrentPath(SECTIONS, 1)).toEqual([]);
  expect(findCurrentPath([], 1)).toEqual([]);
});
