import { makeCourse, makeDocument } from "@/testing/mocks/handlers";

import { buildStacks } from "../stack-rows";

const inGraphs = { course_id: "graphs" };
const bfs = makeDocument({ ...inGraphs, id: "bfs", display_name: "BFS.pdf", created_at: "2026-11-01T10:00:00Z" });
const dijkstra = makeDocument({ ...inGraphs, id: "dij", display_name: "Dijkstra.pdf", created_at: "2026-11-03T10:00:00Z" });
const graphs = makeCourse({ id: "graphs", name: "Graphs" });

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

test("puts Unsorted last", () => {
  const unsorted = makeCourse({ id: "unsorted", name: "Unsorted", is_unsorted: true });
  const zoology = makeCourse({ id: "zoo", name: "Zoology" });
  const documents = [bfs, makeDocument({ id: "u", course_id: "unsorted" }), makeDocument({ id: "z", course_id: "zoo" })];

  const stacks = buildStacks(documents, [unsorted, zoology, graphs], "", "all", "newest");

  expect(stacks.map((stack) => stack.name)).toEqual(["Graphs", "Zoology", "Unsorted"]);
});
