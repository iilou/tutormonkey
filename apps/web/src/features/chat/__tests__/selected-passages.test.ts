import type { ReaderPassage } from "@/types/api";

import {
  appendSelectedPassage,
  contextLimitMessage,
  selectionCountLimit,
  selectionLengthLimit,
} from "../utils/selected-passages";

const passage: ReaderPassage = { kind: "pdf", page: 1, text: "Some text" };

test("adds a new selection", () => {
  expect(appendSelectedPassage([], passage)).toEqual([passage]);
});

test("refuses the same selection twice", () => {
  expect(appendSelectedPassage([passage], { ...passage })).toBe("This selection is already in the chat context.");
});

test("refuses context over the character limit", () => {
  const longPassage: ReaderPassage = { kind: "pdf", page: 2, text: "a".repeat(selectionLengthLimit + 1) };

  expect(contextLimitMessage([longPassage])).toBe(
    "The chat context is too long. Remove the page or a selection to send.",
  );
});

test("refuses context over the passage limit and accepts it at the limit", () => {
  const atLimit = Array.from({ length: selectionCountLimit }, () => passage);

  expect(contextLimitMessage(atLimit)).toBeNull();
  expect(contextLimitMessage([...atLimit, passage])).not.toBeNull();
});

test("refuses adding a selection once the passage limit is reached", () => {
  const atLimit = Array.from({ length: selectionCountLimit }, (_, index) => ({ ...passage, page: index + 1, text: `Text ${index}` }));

  expect(typeof appendSelectedPassage(atLimit, { ...passage, text: "One more" })).toBe("string");
});

test("treats the same text on the same slide as a duplicate", () => {
  const slidePassage: ReaderPassage = { kind: "slide", slide: 3, text: "Use cases" };

  expect(appendSelectedPassage([slidePassage], { ...slidePassage })).toBe(
    "This selection is already in the chat context.",
  );
});

test("keeps the same text from another slide", () => {
  const slidePassage: ReaderPassage = { kind: "slide", slide: 3, text: "Use cases" };
  const otherSlide: ReaderPassage = { kind: "slide", slide: 4, text: "Use cases" };

  expect(appendSelectedPassage([slidePassage], otherSlide)).toEqual([slidePassage, otherSlide]);
});
