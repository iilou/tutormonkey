import { makeCourse, makeDocument } from "@/testing/mocks/handlers";

import { buildStacks } from "../stack-rows";

const bfs = makeDocument({ id: "bfs", display_name: "BFS.pdf", created_at: "2026-11-01T10:00:00Z" });
const dijkstra = makeDocument({ id: "dij", display_name: "Dijkstra.pdf", created_at: "2026-11-03T10:00:00Z" });
const graphs = makeCourse({
  id: "graphs",
  name: "Graphs",
  documents: [
    { id: "bfs", display_name: "BFS.pdf", file_type: "pdf" },
    { id: "dij", display_name: "Dijkstra.pdf", file_type: "pdf" },
  ],
});

function documentIds(documents: { id: string }[]) {
  return documents.map((document) => document.id);
}

test("keeps a course whose name matches the search", () => {
  const stacks = buildStacks([bfs, dijkstra], [graphs], "graph", "all", "newest");

  expect(stacks.map((stack) => stack.name)).toEqual(["Graphs"]);
  expect(documentIds(stacks[0].documents)).toEqual(["dij", "bfs"]);
});

test("keeps a course when one of its documents matches", () => {
  const stacks = buildStacks([bfs, dijkstra], [graphs], "bfs", "all", "newest");

  expect(stacks.map((stack) => stack.name)).toEqual(["Graphs"]);
  expect(documentIds(stacks[0].documents)).toEqual(["bfs"]);
});

test("hides courses with no document of the chosen type", () => {
  expect(buildStacks([bfs, dijkstra], [graphs], "", "slides", "newest")).toEqual([]);
});

test("keeps empty courses when nothing is filtered", () => {
  const empty = makeCourse({ id: "empty", name: "Algebra", documents: [] });

  const stacks = buildStacks([], [empty], "", "all", "newest");

  expect(stacks).toEqual([{ id: "empty", name: "Algebra", courseId: "empty", documents: [] }]);
});

test("drops empty courses once a search is set", () => {
  const empty = makeCourse({ id: "empty", name: "Algebra", documents: [] });

  expect(buildStacks([], [empty], "graph", "all", "newest")).toEqual([]);
});

test("puts documents in no course in a last stack", () => {
  const loose = makeDocument({ id: "loose", display_name: "Loose notes.pdf" });

  const stacks = buildStacks([bfs, dijkstra, loose], [graphs], "", "all", "newest");

  expect(stacks.map((stack) => stack.name)).toEqual(["Graphs", "Not in a course"]);
  expect(documentIds(stacks[1].documents)).toEqual(["loose"]);
});

test("skips course documents missing from the documents list", () => {
  const stacks = buildStacks([bfs], [graphs], "", "all", "name");

  expect(documentIds(stacks[0].documents)).toEqual(["bfs"]);
});
