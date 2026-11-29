import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Citation } from "@/types/api";

import { CitationLinks } from "../citation-links";

function makeCitation(changes: Partial<Citation>): Citation {
  return {
    source_id: "S1",
    document_id: "doc-1",
    title: "Notes",
    location: { kind: "pdf", page: 2 },
    available: true,
    ...changes,
  };
}

test("jumps within the current document", async () => {
  const onGoToLocation = vi.fn();
  render(<CitationLinks citations={[makeCitation({})]} currentDocumentId="doc-1" onGoToLocation={onGoToLocation} />);

  await userEvent.click(screen.getByRole("button", { name: "[S1] Notes, Page 2" }));

  expect(onGoToLocation).toHaveBeenCalledWith({ kind: "pdf", page: 2 });
});

test("links to other documents", () => {
  const citation = makeCitation({ document_id: "doc-2" });
  render(<CitationLinks citations={[citation]} currentDocumentId="doc-1" onGoToLocation={vi.fn()} />);

  expect(screen.getByRole("link")).toHaveAttribute("href", "/documents/doc-2?sourcePage=2");
});

test("marks citations to deleted documents", () => {
  const citation = makeCitation({ document_id: "doc-2", available: false });
  render(<CitationLinks citations={[citation]} currentDocumentId="doc-1" onGoToLocation={vi.fn()} />);

  expect(screen.getByText(/source deleted/)).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
