import { render, screen } from "@testing-library/react";

import type { Citation } from "@/types/api";

import { CitationLinks } from "../citation-links";

function makeCitation(changes: Partial<Citation>): Citation {
  return {
    source_id: "S1",
    document_id: "doc-1",
    display_name: "Notes",
    location: { kind: "pdf", page: 2 },
    available: true,
    ...changes,
  };
}

test("links within the current document and keeps the conversation", () => {
  render(<CitationLinks citations={[makeCitation({})]} currentDocumentId="doc-1" conversationId="conv-1" />);

  const link = screen.getByRole("link", { name: "[S1] Notes, Page 2" });
  expect(link).toHaveAttribute("href", "/documents/doc-1?sourcePage=2&conversation=conv-1");
});

test("links to other documents without the conversation", () => {
  const citation = makeCitation({ document_id: "doc-2" });
  render(<CitationLinks citations={[citation]} currentDocumentId="doc-1" conversationId="conv-1" />);

  expect(screen.getByRole("link")).toHaveAttribute("href", "/documents/doc-2?sourcePage=2");
});

test("marks citations to deleted documents", () => {
  const citation = makeCitation({ document_id: null, display_name: null, available: false });
  render(<CitationLinks citations={[citation]} currentDocumentId="doc-1" />);

  expect(screen.getByText("[S1] Deleted document, Page 2")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
