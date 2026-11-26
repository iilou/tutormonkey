import type { DocumentPassage } from "@/lib/document-location";

const selectionLengthLimit = 6_000;
const selectionCountLimit = 24;

export function appendSelectedPassage(selections: DocumentPassage[], passage: DocumentPassage) {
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

function samePassage(a: DocumentPassage, b: DocumentPassage) {
  return a.text === b.text && (a.kind === "pdf" && b.kind === "pdf"
    ? a.page === b.page
    : a.kind === "text" && b.kind === "text" && a.start === b.start && a.end === b.end);
}
