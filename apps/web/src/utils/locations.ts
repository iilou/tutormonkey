import type { DocumentLocation, FileType } from "@/types/api";

const locationKinds: Record<FileType, DocumentLocation["kind"]> = { pdf: "pdf", text: "text", slides: "slide" };

export function locationKindFor(fileType: FileType) {
  return locationKinds[fileType];
}

export function locationLabel(location: DocumentLocation) {
  if (location.kind === "pdf") {
    return `Page ${location.page}`;
  }
  if (location.kind === "slide") {
    return `Slide ${location.slide}`;
  }
  return `Text offsets ${location.start}–${location.end}`;
}

export function shortLocationLabel(location: DocumentLocation) {
  if (location.kind === "pdf") {
    return `P${location.page}`;
  }
  if (location.kind === "slide") {
    return `S${location.slide}`;
  }
  return locationLabel(location);
}

export function pageKeycapLabel(location: DocumentLocation) {
  if (location.kind === "pdf") {
    return `p ${location.page}`;
  }
  if (location.kind === "slide") {
    return `s ${location.slide}`;
  }
  return null;
}

type SearchParams = Record<string, string | string[] | undefined>;

export function parseSourceLocation(params: SearchParams): DocumentLocation | null {
  const page = readPositiveInteger(params.sourcePage);
  if (page !== null && page >= 1) {
    return { kind: "pdf", page };
  }

  const slide = readPositiveInteger(params.sourceSlide);
  if (slide !== null && slide >= 1) {
    return { kind: "slide", slide };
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
