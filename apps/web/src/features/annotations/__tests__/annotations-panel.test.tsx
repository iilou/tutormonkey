import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { type ComponentProps, useState } from "react";

import { API_URL, makeAnnotation } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Annotation } from "@/types/api";

import { AnnotationsPanel } from "../components/annotations-panel";

type Sent = { method: string; body: unknown };

function serveAnnotations(initial: Annotation[]) {
  let annotations = initial;
  const sent: Sent[] = [];
  server.use(
    http.get(`${API_URL}/documents/doc-1/annotations`, () => HttpResponse.json(annotations)),
    http.post(`${API_URL}/documents/doc-1/annotations`, async ({ request }) => {
      const body = (await request.json()) as Partial<Annotation>;
      sent.push({ method: "POST", body });
      const created = makeAnnotation({
        id: "annotation-new",
        citations: [],
        ...body,
        title: body.title || "Written title",
      });
      annotations = [...annotations, created];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.patch(`${API_URL}/annotations/:id`, async ({ request, params }) => {
      const body = (await request.json()) as Partial<Annotation>;
      sent.push({ method: "PATCH", body });
      annotations = annotations.map((item) => (item.id === params.id ? { ...item, ...body } : item));
      return HttpResponse.json(annotations.find((item) => item.id === params.id));
    }),
    http.delete(`${API_URL}/annotations/:id`, ({ params }) => {
      annotations = annotations.filter((item) => item.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

function panel(props: Partial<ComponentProps<typeof AnnotationsPanel>> = {}) {
  return (
    <AnnotationsPanel
      documentId="doc-1"
      fileType="pdf"
      currentPage={4}
      onGoToLocation={vi.fn()}
      onUnsavedChange={vi.fn()}
      onDeleted={vi.fn()}
      {...props}
    />
  );
}

function TurningPanel() {
  const [page, setPage] = useState(4);
  return (
    <>
      <button onClick={() => setPage(9)}>Turn the page</button>
      {panel({ currentPage: page })}
    </>
  );
}

test("groups annotations by page in reading order and marks the current page", async () => {
  serveAnnotations([
    makeAnnotation({ id: "a", page: 12, title: "Late" }),
    makeAnnotation({ id: "b", page: 4, title: "Early" }),
    makeAnnotation({ id: "c", page: 12, title: "Later" }),
  ]);
  renderWithQueryClient(panel());

  const current = await screen.findByRole("region", { name: "Page 4" });
  expect(within(current).getByText("Current")).toBeInTheDocument();
  const last = screen.getByRole("region", { name: "Page 12" });
  expect(within(last).queryByText("Current")).not.toBeInTheDocument();
  const titles = screen.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent);
  expect(titles).toEqual(["Early", "Late", "Later"]);
});

test.each([
  ["pdf", "Page 2", { kind: "pdf", page: 2 }],
  ["slides", "Slide 2", { kind: "slide", slide: 2 }],
] as const)("a page heading jumps the %s reader", async (fileType, name, location) => {
  serveAnnotations([makeAnnotation()]);
  const onGoToLocation = vi.fn();
  renderWithQueryClient(panel({ fileType, onGoToLocation }));

  await userEvent.click(await screen.findByRole("button", { name }));

  expect(onGoToLocation).toHaveBeenCalledWith(location);
});

test("expands to the rendered text with its citation", async () => {
  serveAnnotations([makeAnnotation()]);
  renderWithQueryClient(panel());

  await userEvent.click(await screen.findByRole("button", { name: "Expand Cell energy" }));

  expect(screen.getByRole("link", { name: "[S1] Biology notes.pdf · P2" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Collapse Cell energy" })).toHaveAttribute("aria-expanded", "true");
});

test("adds an annotation to the page it was started on", async () => {
  const sent = serveAnnotations([]);
  renderWithQueryClient(<TurningPanel />);
  await userEvent.click(await screen.findByRole("button", { name: "Add" }));
  const form = screen.getByRole("form", { name: "New annotation" });
  expect(within(form).getByRole("button", { name: "Save" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Text (Markdown)"), "**Key** idea");

  await userEvent.click(screen.getByRole("button", { name: "Turn the page" }));
  expect(screen.getByLabelText("Text (Markdown)")).toHaveValue("**Key** idea");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Written title" })).toBeInTheDocument();
  expect(sent).toEqual([{ method: "POST", body: { page: 4, title: "", content: "**Key** idea" } }]);
  expect(screen.getByText("Key").tagName).toBe("STRONG");
  expect(screen.queryByRole("form")).not.toBeInTheDocument();
});

test("keeps the draft when saving fails", async () => {
  serveAnnotations([]);
  server.use(
    http.post(`${API_URL}/documents/doc-1/annotations`, () =>
      HttpResponse.json({ detail: "Too many requests." }, { status: 429 }),
    ),
  );
  renderWithQueryClient(panel());
  await userEvent.click(await screen.findByRole("button", { name: "Add" }));
  await userEvent.type(screen.getByLabelText("Text (Markdown)"), "Mine");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
  expect(screen.getByLabelText("Text (Markdown)")).toHaveValue("Mine");
});

test("edits the title and text", async () => {
  const sent = serveAnnotations([makeAnnotation({ content: "Old", citations: [] })]);
  renderWithQueryClient(panel());
  await userEvent.click(await screen.findByRole("button", { name: "Edit Cell energy" }));
  expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  await userEvent.clear(screen.getByLabelText("Title"));
  await userEvent.type(screen.getByLabelText("Title"), "ATP");
  await userEvent.clear(screen.getByLabelText("Text (Markdown)"));
  await userEvent.type(screen.getByLabelText("Text (Markdown)"), "New");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "ATP" })).toBeInTheDocument();
  expect(screen.getByText("New")).toBeVisible();
  expect(sent).toEqual([{ method: "PATCH", body: { title: "ATP", content: "New" } }]);
});

test("reports unsaved text and clears it on cancel", async () => {
  serveAnnotations([makeAnnotation({ content: "Old", citations: [] })]);
  const onUnsavedChange = vi.fn();
  renderWithQueryClient(panel({ onUnsavedChange }));
  await userEvent.click(await screen.findByRole("button", { name: "Edit Cell energy" }));
  expect(onUnsavedChange).toHaveBeenLastCalledWith(false);

  await userEvent.type(screen.getByLabelText("Text (Markdown)"), "!");
  expect(onUnsavedChange).toHaveBeenLastCalledWith(true);

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onUnsavedChange).toHaveBeenLastCalledWith(false);
  expect(screen.getByText("Old")).toBeInTheDocument();
});

test("deletes an annotation after confirming", async () => {
  serveAnnotations([makeAnnotation()]);
  const onDeleted = vi.fn();
  renderWithQueryClient(panel({ onDeleted }));

  await userEvent.click(await screen.findByRole("button", { name: "Delete Cell energy" }));
  await userEvent.click(screen.getByRole("button", { name: "Delete" }));

  expect(await screen.findByText("No annotations.")).toBeInTheDocument();
  await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
});

test("keeps the annotation when deleting is cancelled", async () => {
  serveAnnotations([makeAnnotation()]);
  renderWithQueryClient(panel());

  await userEvent.click(await screen.findByRole("button", { name: "Delete Cell energy" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Cell energy" })).toBeInTheDocument();
});

test("offers a retry when loading fails", async () => {
  server.use(http.get(`${API_URL}/documents/doc-1/annotations`, () => new HttpResponse(null, { status: 500 })));
  renderWithQueryClient(panel());
  const retry = await screen.findByRole("button", { name: "Retry annotations" });
  serveAnnotations([makeAnnotation()]);

  await userEvent.click(retry);

  expect(await screen.findByRole("heading", { name: "Cell energy" })).toBeInTheDocument();
});
