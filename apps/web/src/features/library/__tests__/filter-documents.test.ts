import { makeDocument } from "@/testing/mocks/handlers";

import { filterAndSort } from "../utils/filter-documents";

const biology = makeDocument({ id: "1", display_name: "Biology notes.pdf", created_at: "2026-11-01T10:00:00Z" });
const history = makeDocument({
  id: "2",
  display_name: "history essay",
  file_type: "text",
  created_at: "2026-11-03T10:00:00Z",
});
const lecture = makeDocument({
  id: "3",
  display_name: "Lecture 10",
  file_type: "slides",
  created_at: "2026-11-02T10:00:00Z",
});
const lectureNine = makeDocument({ id: "4", display_name: "Lecture 9", created_at: "2026-10-01T10:00:00Z" });
const all = [biology, history, lecture, lectureNine];

function names(documents: { display_name: string }[]) {
  return documents.map((document) => document.display_name);
}

test("searches display names without caring about case", () => {
  expect(names(filterAndSort(all, "HISTORY", "all", "newest"))).toEqual(["history essay"]);
});

test("filters by file type", () => {
  expect(names(filterAndSort(all, "", "slides", "newest"))).toEqual(["Lecture 10"]);
});

test("sorts newest first", () => {
  expect(names(filterAndSort(all, "", "all", "newest"))).toEqual([
    "history essay",
    "Lecture 10",
    "Biology notes.pdf",
    "Lecture 9",
  ]);
});

test("sorts oldest first", () => {
  expect(names(filterAndSort(all, "", "all", "oldest"))[0]).toBe("Lecture 9");
});

test("sorts by name with numbers in order", () => {
  expect(names(filterAndSort(all, "", "all", "name"))).toEqual([
    "Biology notes.pdf",
    "history essay",
    "Lecture 9",
    "Lecture 10",
  ]);
});

test("does not change the list it was given", () => {
  const given = [...all];

  filterAndSort(given, "", "all", "name");

  expect(given).toEqual(all);
});
