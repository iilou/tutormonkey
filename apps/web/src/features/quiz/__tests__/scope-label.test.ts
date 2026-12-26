import { makeQuiz } from "@/testing/mocks/handlers";
import type { Quiz } from "@/types/api";

import { scopeLabel } from "../utils/scope-label";

const cases: [Partial<Quiz>, string][] = [
  [{ file_type: "pdf", pages: null }, "whole book"],
  [{ file_type: "pdf", pages: { start: 400, end: 520 } }, "pages 400–520"],
  [{ file_type: "pdf", pages: { start: 12, end: 12 } }, "page 12"],
  [{ file_type: "slides", pages: null }, "whole deck"],
  [{ file_type: "slides", pages: { start: 3, end: 5 } }, "slides 3–5"],
  [{ topic: "enzymes" }, "enzymes"],
  [{ topic: "enzymes", pages: { start: 2, end: 9 } }, "enzymes · pages 2–9"],
];

test.each(cases)("labels the scope %#", (changes, label) => {
  expect(scopeLabel(makeQuiz(changes))).toBe(label);
});
