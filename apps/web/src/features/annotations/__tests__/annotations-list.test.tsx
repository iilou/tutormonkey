import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeAnnotation } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { AnnotationsList } from "../components/annotations-list";

test("shows saved annotations with readable citation markers", async () => {
  renderWithQueryClient(<AnnotationsList documentId="doc-1" onGoToLocation={vi.fn()} />);

  expect(await screen.findByText("Mitochondria make energy [S1].")).toBeInTheDocument();
});

test("starts collapsed with the answer preview and no source chips", async () => {
  renderWithQueryClient(<AnnotationsList documentId="doc-1" onGoToLocation={vi.fn()} />);

  const expandButton = await screen.findByRole("button", { name: "Expand annotation" });
  expect(expandButton).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByText("Mitochondria make energy [S1].")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "P2" })).not.toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Cited sources" })).not.toBeInTheDocument();
});

test("expands and collapses an annotation", async () => {
  renderWithQueryClient(<AnnotationsList documentId="doc-1" onGoToLocation={vi.fn()} />);

  await userEvent.click(await screen.findByRole("button", { name: "Expand annotation" }));

  const collapseButton = screen.getByRole("button", { name: "Collapse annotation" });
  expect(collapseButton).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "P2" })).toBeInTheDocument();

  await userEvent.click(collapseButton);

  expect(screen.getByRole("button", { name: "Expand annotation" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "P2" })).not.toBeInTheDocument();
});

test("jumps to the supplied context", async () => {
  const onGoToLocation = vi.fn();
  renderWithQueryClient(<AnnotationsList documentId="doc-1" onGoToLocation={onGoToLocation} />);

  await userEvent.click(await screen.findByRole("button", { name: "Expand annotation" }));
  await userEvent.click(screen.getByRole("button", { name: "P2" }));

  expect(onGoToLocation).toHaveBeenCalledWith({ kind: "pdf", page: 2 });
});

test("deletes an annotation after confirming", async () => {
  let isDeleted = false;
  server.use(
    http.get(`${API_URL}/documents/doc-1/annotations`, () => HttpResponse.json(isDeleted ? [] : [makeAnnotation()])),
    http.delete(`${API_URL}/annotations/annotation-1`, () => {
      isDeleted = true;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderWithQueryClient(<AnnotationsList documentId="doc-1" onGoToLocation={vi.fn()} />);

  await userEvent.click(await screen.findByRole("button", { name: "Delete annotation" }));
  await userEvent.click(screen.getByRole("button", { name: "Delete" }));

  expect(await screen.findByText("No saved annotations.")).toBeInTheDocument();
});

test("keeps the annotation when deleting is cancelled", async () => {
  renderWithQueryClient(<AnnotationsList documentId="doc-1" onGoToLocation={vi.fn()} />);

  await userEvent.click(await screen.findByRole("button", { name: "Delete annotation" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByText("Mitochondria make energy [S1].")).toBeInTheDocument();
});
