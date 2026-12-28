import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse } from "@/testing/mocks/handlers";
import { getSectionsQueryOptions } from "@/features/reader/api/get-sections";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { DocumentSection, FileType } from "@/types/api";

import { ShelfPanel } from "../shelf-panel";

const SECTIONS: DocumentSection[] = [
  { id: "s1", title: "Vectors", level: 1, start_page: 3, end_page: 11, children: [] },
  { id: "s2", title: "Matrices", level: 1, start_page: 12, end_page: 20, children: [] },
];

function serveSections(sections: DocumentSection[]) {
  const requested = vi.fn();
  server.use(
    http.get(`${API_URL}/documents/doc-1/sections`, () => {
      requested();
      return HttpResponse.json(sections);
    }),
  );
  return requested;
}

function renderPanel(fileType: FileType = "pdf", onGoToPage = vi.fn()) {
  const view = renderWithQueryClient(
    <ShelfPanel documentId="doc-1" fileType={fileType} currentPage={1} onGoToPage={onGoToPage} onClose={() => {}} />,
  );
  return { ...view, onGoToPage };
}

function tab(name: string) {
  return screen.queryByRole("tab", { name: new RegExp(name) });
}

beforeEach(() => {
  window.sessionStorage.clear();
  const documents = [{ id: "doc-1", display_name: "Biology notes.pdf", file_type: "pdf" as const }];
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse({ documents })])));
});

test("shows only the shelf tab when the document has no sections", async () => {
  const requested = serveSections([]);
  renderPanel();

  await waitFor(() => expect(requested).toHaveBeenCalled());
  expect(await screen.findByText("Linear Algebra")).toBeInTheDocument();
  expect(tab("Chapters")).not.toBeInTheDocument();
  expect(tab("Shelf")).toHaveAttribute("aria-selected", "true");
});

test("offers the chapters tab when sections exist", async () => {
  serveSections(SECTIONS);
  renderPanel();

  expect(await screen.findByRole("tab", { name: /Chapters/ })).toBeInTheDocument();
  expect(screen.getByRole("navigation", { name: "Chapters" })).toBeInTheDocument();
});

test("remembers the last chosen tab", async () => {
  serveSections(SECTIONS);
  const { unmount } = renderPanel();
  await userEvent.click(await screen.findByRole("tab", { name: /Shelf/ }));
  await screen.findByRole("tab", { name: /Chapters/ });
  unmount();

  renderPanel();

  await screen.findByRole("tab", { name: /Chapters/ });
  expect(tab("Shelf")).toHaveAttribute("aria-selected", "true");
  expect(tab("Chapters")).toHaveAttribute("aria-selected", "false");
});

test("falls back to shelf when the remembered chapters tab is unavailable", async () => {
  window.sessionStorage.setItem("tutormonkey:shelf-tab", "Chapters");
  const requested = serveSections([]);
  renderPanel();

  await waitFor(() => expect(requested).toHaveBeenCalled());
  expect(await screen.findByText("Linear Algebra")).toBeInTheDocument();
  expect(tab("Shelf")).toHaveAttribute("aria-selected", "true");
});

test("does not fetch sections for slides", async () => {
  const requested = serveSections(SECTIONS);
  renderPanel("slides");

  expect(await screen.findByText("Linear Algebra")).toBeInTheDocument();
  expect(requested).not.toHaveBeenCalled();
  expect(tab("Chapters")).not.toBeInTheDocument();
});

test("clicking a chapter jumps the reader", async () => {
  serveSections(SECTIONS);
  const { onGoToPage } = renderPanel();

  await userEvent.click(await screen.findByRole("button", { name: "Matrices, page 12" }));

  expect(onGoToPage).toHaveBeenCalledWith(12);
});

test("remembers the scroll position of each tab", async () => {
  serveSections(SECTIONS);
  renderPanel();
  await userEvent.click(await screen.findByRole("tab", { name: /Shelf/ }));
  const shelfArea = screen.getByRole("tabpanel");
  shelfArea.scrollTop = 40;
  fireEvent.scroll(shelfArea);

  await userEvent.click(screen.getByRole("tab", { name: /Chapters/ }));
  expect(screen.getByRole("tabpanel").scrollTop).toBe(0);

  await userEvent.click(screen.getByRole("tab", { name: /Shelf/ }));
  expect(screen.getByRole("tabpanel").scrollTop).toBe(40);
});

test("starts the next document's chapters expanded when its sections are cached", async () => {
  const nextSections: DocumentSection[] = [
    {
      id: "t1",
      title: "Groups",
      level: 1,
      start_page: 1,
      end_page: 9,
      children: [{ id: "t1a", title: "Cosets", level: 2, start_page: 4, end_page: 9, children: [] }],
    },
  ];
  serveSections(SECTIONS);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(getSectionsQueryOptions("doc-2").queryKey, nextSections);
  function panelFor(documentId: string) {
    return (
      <QueryClientProvider client={queryClient}>
        <ShelfPanel documentId={documentId} fileType="pdf" currentPage={1} onGoToPage={() => {}} onClose={() => {}} />
      </QueryClientProvider>
    );
  }
  const { rerender } = render(panelFor("doc-1"));
  await screen.findByRole("button", { name: "Vectors, page 3" });

  rerender(panelFor("doc-2"));

  expect(screen.getByRole("button", { name: "Cosets, page 4" })).toBeInTheDocument();
});
