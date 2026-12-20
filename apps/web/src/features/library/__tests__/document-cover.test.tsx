import { screen } from "@testing-library/react";

import { makeDocument } from "@/testing/mocks/handlers";
import { renderWithQueryClient } from "@/testing/test-utils";

import { DocumentCover } from "../components/document-cover";

test("links the cover to the document and shows its name, type and upload date", () => {
  renderWithQueryClient(<DocumentCover document={makeDocument()} />);

  expect(screen.getByRole("link", { name: "Biology notes.pdf" })).toHaveAttribute("href", "/documents/doc-1");
  expect(screen.getByText("Biology notes")).toHaveClass("text-fg");
  const typeLabel = screen.getByTitle("Uploaded Nov 1, 2026");
  expect(typeLabel).toHaveTextContent("Uploaded Nov 1, 2026, pdf");
});

test("a cover without an image shows a file type placeholder, not a printed title", () => {
  renderWithQueryClient(<DocumentCover document={makeDocument({ cover_url: null })} />);

  const link = screen.getByRole("link", { name: "Biology notes.pdf" });
  expect(link).not.toHaveTextContent("Biology notes");
  expect(link).toHaveTextContent("pdf");
});

test("cards fade in one after another", () => {
  renderWithQueryClient(<DocumentCover document={makeDocument()} index={3} />);

  expect(screen.getByRole("listitem").getAttribute("style")).toContain("animation-delay: 120ms");
});

test.each([
  [{ upload_status: "pending" }, "upload pending"],
  [{ upload_status: "failed" }, "upload failed"],
  [{ index_status: "queued" }, "queued"],
  [{ index_status: "processing" }, "indexing"],
  [{ index_status: "failed", index_error: "No text found." }, "failed"],
] as const)("shows a pill when the document is not ready: %o", (changes, pill) => {
  renderWithQueryClient(<DocumentCover document={makeDocument(changes)} />);

  expect(screen.getByRole("status")).toHaveTextContent(pill);
});

test("shows no pill when the index is ready", () => {
  renderWithQueryClient(<DocumentCover document={makeDocument()} />);

  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("a failed index pill carries the error as its title", () => {
  const failed = makeDocument({ index_status: "failed", index_error: "No text found." });
  renderWithQueryClient(<DocumentCover document={failed} />);

  expect(screen.getByRole("status")).toHaveAttribute("title", "No text found.");
});

test("an unavailable upload is not a link", () => {
  renderWithQueryClient(<DocumentCover document={makeDocument({ upload_status: "pending" })} />);

  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.getByText("Biology notes")).toBeInTheDocument();
});

test("a long file name becomes a clean title that truncates with the full name on hover", () => {
  const longName = "Dive-Into-Deep-Learning-Basics-Pytorch-Second-Edition-Final.pdf";
  renderWithQueryClient(<DocumentCover document={makeDocument({ display_name: longName })} />);

  const name = screen.getByText("Dive Into Deep Learning Basics Pytorch Second Edition Final");
  expect(name).toHaveClass("truncate");
  expect(name).toHaveAttribute("title", longName);
});

test("the small cover is only the face", () => {
  renderWithQueryClient(<DocumentCover document={makeDocument({ index_status: "queued" })} size="sm" />);

  expect(screen.getByText("Biology notes")).toHaveClass("line-clamp-3");
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByText("Nov 1, 2026")).not.toBeInTheDocument();
});
