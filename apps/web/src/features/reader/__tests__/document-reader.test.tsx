import { screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { useEffect } from "react";

import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { DocumentLocation } from "@/types/api";

import { DocumentReader } from "../components/document-reader";
import type { ApplyReaderJump } from "../utils/reader-jump";
import { isSlideInRange } from "../utils/slide-pages";

const SLIDE_COUNT = 30;

const openedAt = vi.fn();

afterEach(() => openedAt.mockReset());

vi.mock("../api/download-document", () => ({
  downloadDocument: () => Promise.resolve(new Uint8Array(4)),
}));

vi.mock("../components/slide-reader", () => ({
  SlideReader: FakeSlideReader,
}));

vi.mock("../components/pdf-reader", () => ({
  PdfReader: FakePdfReader,
}));

function FakePdfReader({ onPageChange }: { onPageChange: (page: number) => void }) {
  useEffect(() => {
    onPageChange(2);
  }, [onPageChange]);
  return <p>Pdf reader</p>;
}

function FakeSlideReader({ jump, applyJump }: {
  jump: { slide: number; offset?: number } | null;
  applyJump: ApplyReaderJump;
}) {
  useEffect(() => {
    if (!jump) return;
    applyJump(jump, () => {
      openedAt(jump);
      return isSlideInRange(jump.slide, SLIDE_COUNT);
    });
  }, [applyJump, jump]);
  return <p>Slide reader</p>;
}

function renderReader(initialLocation: DocumentLocation | null) {
  const document = makeDocument({ file_type: "slides", file_size: 4 });
  renderWithQueryClient(
    <DocumentReader
      ref={null}
      document={document}
      initialLocation={initialLocation}
      onCapture={() => undefined}
      onContextChange={() => {}}
    />,
  );
}

test("slides documents open the slide reader", async () => {
  renderReader(null);

  expect(await screen.findByText("Slide reader")).toBeInTheDocument();
});

test("test_jump_past_last_slide_fails", async () => {
  renderReader({ kind: "slide", slide: 40 });

  expect(await screen.findByText("This source location is unavailable.")).toBeInTheDocument();
});

test("a jump inside the deck succeeds", async () => {
  renderReader({ kind: "slide", slide: 4 });

  expect(await screen.findByText("Slide reader")).toBeInTheDocument();
  expect(screen.queryByText("This source location is unavailable.")).not.toBeInTheDocument();
});

test("a page citation cannot open in a deck", async () => {
  renderReader({ kind: "pdf", page: 2 });

  expect(await screen.findByText("This source location is unavailable.")).toBeInTheDocument();
});

test("reports the current pdf page even when it has no text", async () => {
  const onPageChange = vi.fn();
  const document = makeDocument({ file_type: "pdf", file_size: 4 });
  renderWithQueryClient(
    <DocumentReader
      ref={null}
      document={document}
      initialLocation={null}
      onCapture={() => undefined}
      onContextChange={() => {}}
      onPageChange={onPageChange}
    />,
  );

  expect(await screen.findByText("Pdf reader")).toBeInTheDocument();
  expect(onPageChange).toHaveBeenCalledWith(2);
});

function serveBookmark(page: number) {
  server.use(
    http.get(`${API_URL}/documents/doc-1/bookmark`, () => HttpResponse.json({ page, page_offset: 0.4 })),
  );
}

test("opens at the exact bookmarked spot", async () => {
  serveBookmark(12);
  renderReader(null);

  await waitFor(() => expect(openedAt).toHaveBeenCalledExactlyOnceWith({ slide: 12, offset: 0.4 }));
});

test("a link to a page wins over the bookmark", async () => {
  serveBookmark(12);
  renderReader({ kind: "slide", slide: 4 });

  await waitFor(() => expect(openedAt).toHaveBeenCalledExactlyOnceWith({ slide: 4 }));
});

test("does not show the first page while the bookmark is still loading", async () => {
  server.use(http.get(`${API_URL}/documents/doc-1/bookmark`, () => delay("infinite")));
  renderReader(null);

  await expect(screen.findByText("Slide reader", {}, { timeout: 100 })).rejects.toThrow();
  expect(screen.getByText("Loading document…")).toBeInTheDocument();
});

test("still opens the document when the bookmark can't be loaded", async () => {
  server.use(http.get(`${API_URL}/documents/doc-1/bookmark`, () => HttpResponse.json({}, { status: 500 })));
  renderReader(null);

  expect(await screen.findByText("Slide reader")).toBeInTheDocument();
  expect(await screen.findByText(/Couldn’t load your bookmark/)).toBeInTheDocument();
  expect(openedAt).not.toHaveBeenCalled();
});
