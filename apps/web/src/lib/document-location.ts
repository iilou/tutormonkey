export type DocumentLocation =
  | { kind: "pdf"; page: number }
  | { kind: "text"; start: number; end: number };

export type DocumentPassage = DocumentLocation & { text: string };
export type NavigateToSource = (source: DocumentLocation, crossDocument?: boolean) => void;

export type ReadingPosition = { page: number } | { offset: number };

export type Citation = {
  source_id: string;
  document_id: string;
  index_id: string;
  chunk_id: string;
  title: string;
  location: DocumentLocation;
};

export function sourceHref(documentId: string, location: DocumentLocation) {
  const source = location.kind === "pdf"
    ? `sourcePage=${location.page}`
    : `sourceStart=${location.start}&sourceEnd=${location.end}`;
  return `/dashboard/documents/${encodeURIComponent(documentId)}?${source}`;
}

export function sourceLocation(params: Record<string, string | string[] | undefined>): DocumentLocation | null {
  function number(value: string | string[] | undefined) {
    return typeof value === "string" && /^\d{1,16}$/.test(value) && Number.isSafeInteger(Number(value))
      ? Number(value) : null;
  }
  const page = number(params.sourcePage);
  const start = number(params.sourceStart);
  const end = number(params.sourceEnd);
  if (page !== null && page > 0 && params.sourceStart === undefined && params.sourceEnd === undefined) {
    return { kind: "pdf", page };
  }
  return params.sourcePage === undefined && start !== null && end !== null && end > start
    ? { kind: "text", start, end } : null;
}

const number = new Intl.NumberFormat("en");

export function documentLocationLabel(location: DocumentLocation) {
  return location.kind === "pdf" ? `Page ${location.page}` : `Text offsets ${location.start}–${location.end}`;
}

export function readingPositionLabel(position: ReadingPosition | null) {
  if (!position) return "No saved position";
  return "page" in position ? `Page ${number.format(position.page)}` : `Offset ${number.format(position.offset)}`;
}
