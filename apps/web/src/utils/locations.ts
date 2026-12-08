import type { DocumentLocation, ReadingPosition } from "@/types/api";

const numberFormat = new Intl.NumberFormat("en");

export function locationLabel(location: DocumentLocation) {
  if (location.kind === "pdf") {
    return `Page ${location.page}`;
  }
  return `Text offsets ${location.start}–${location.end}`;
}

export function shortLocationLabel(location: DocumentLocation) {
  if (location.kind === "pdf") {
    return `P${location.page}`;
  }
  return locationLabel(location);
}

export function readingPositionLabel(position: ReadingPosition | null) {
  if (!position) {
    return "no saved position";
  }
  if ("page" in position) {
    return `page ${numberFormat.format(position.page)}`;
  }
  return `offset ${numberFormat.format(position.offset)}`;
}

type SearchParams = Record<string, string | string[] | undefined>;

export function parseSourceLocation(params: SearchParams): DocumentLocation | null {
  const page = readPositiveInteger(params.sourcePage);
  if (page !== null && page >= 1) {
    return { kind: "pdf", page };
  }

  const start = readPositiveInteger(params.sourceStart);
  const end = readPositiveInteger(params.sourceEnd);
  if (start !== null && end !== null && end > start) {
    return { kind: "text", start, end };
  }

  return null;
}

export function parseConversationId(params: SearchParams): string | null {
  const value = params.conversation;
  if (Array.isArray(value)) {
    return value[0] || null;
  }
  return value || null;
}

function readPositiveInteger(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^\d{1,15}$/.test(value)) {
    return null;
  }
  return Number(value);
}
