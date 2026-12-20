import type { ReaderPassage } from "@/types/api";

export const selectionLengthLimit = 8_000;
export const selectionCountLimit = 24;

export function appendSelectedPassage(selections: ReaderPassage[], passage: ReaderPassage) {
  if (passage.text.length > selectionLengthLimit) {
    return "Select a shorter passage to add it to chat.";
  }
  if (selections.some((item) => samePassage(item, passage))) {
    return "This selection is already in the chat context.";
  }
  const length = selections.reduce((total, item) => total + item.text.length, passage.text.length);
  if (selections.length >= selectionCountLimit || length > selectionLengthLimit) {
    return "The chat selection limit is reached. Remove a selection or select a shorter passage.";
  }
  return [...selections, passage];
}

export function contextLimitMessage(context: ReaderPassage[]) {
  const length = context.reduce((total, item) => total + item.text.length, 0);
  const isOverLimit = context.length > selectionCountLimit || length > selectionLengthLimit;
  if (isOverLimit) {
    return "The chat context is too long. Remove the page or a selection to send.";
  }
  return null;
}

function samePassage(a: ReaderPassage, b: ReaderPassage) {
  if (a.text !== b.text) {
    return false;
  }
  if (a.kind === "pdf" && b.kind === "pdf") {
    return a.page === b.page;
  }
  if (a.kind === "slide" && b.kind === "slide") {
    return a.slide === b.slide;
  }
  if (a.kind === "text" && b.kind === "text") {
    return a.start === b.start && a.end === b.end;
  }
  return false;
}
