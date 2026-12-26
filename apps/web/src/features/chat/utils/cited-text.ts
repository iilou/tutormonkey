import type { Citation, DocumentLocation } from "@/types/api";
import { assertNever } from "@/utils/assert-never";

const CITATION_RUN = /[ \t]*\[\[S\d+\]\](?:[ \t]*\[\[S\d+\]\])*/g;
const SOURCE_ID = /S\d+/g;
const MARKDOWN_SYMBOLS = /[\\`*_{}[\]()#+\-.!|<>~$]/g;

type CitedText = {
  content: string;
  citations: Citation[];
  openDocumentId: string;
  isMarkdown: boolean;
};

export function citePages({ content, citations, openDocumentId, isMarkdown }: CitedText) {
  return content.replace(CITATION_RUN, (run) => {
    const sourceIds = run.match(SOURCE_ID) ?? [];
    const labels = sourceIds.flatMap((sourceId) => {
      const citation = citations.find((candidate) => candidate.source_id === sourceId);
      if (!citation?.available) {
        return [];
      }
      const label = describeSource(citation, openDocumentId);
      return isMarkdown ? label.replace(MARKDOWN_SYMBOLS, "\\$&") : label;
    });
    if (labels.length === 0) {
      return "";
    }
    return ` (${[...new Set(labels)].join("; ")})`;
  });
}

function describeSource(citation: Citation, openDocumentId: string) {
  const place = describePlace(citation.location);
  if (citation.document_id === openDocumentId || !citation.display_name) {
    return place;
  }
  return `${citation.display_name}, ${place}`;
}

function describePlace(location: DocumentLocation) {
  switch (location.kind) {
    case "pdf":
      return `p. ${location.page}`;
    case "slide":
      return `slide ${location.slide}`;
    default:
      return assertNever(location);
  }
}
