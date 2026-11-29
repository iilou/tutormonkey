import type { ReaderPassage } from "@/types/api";

import { appendSelectedPassage } from "../utils/selected-passages";

const passage: ReaderPassage = { kind: "pdf", page: 1, text: "Some text" };

test("adds a new selection", () => {
  expect(appendSelectedPassage([], passage)).toEqual([passage]);
});

test("refuses the same selection twice", () => {
  expect(appendSelectedPassage([passage], { ...passage })).toBe("This selection is already in the chat context.");
});
