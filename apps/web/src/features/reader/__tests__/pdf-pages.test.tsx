import { act, render, screen } from "@testing-library/react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { createRef } from "react";

import { PdfPages } from "../components/pdf-pages";

vi.mock("react-pdf", () => ({ Page: ({ pageNumber }: { pageNumber: number }) => <p>Page {pageNumber}</p> }));

const PAGE_WIDTH = 100;

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

function makePdf(heights: Record<number, number>, numPages: number) {
  const waiting: (() => void)[] = [];
  const middle = Math.ceil(numPages / 2);
  let hasMeasuredMiddle = false;
  const getPage = vi.fn((number: number) => {
    const page = { getViewport: () => ({ width: PAGE_WIDTH, height: heights[number] ?? 200 }) };
    if (number === middle && !hasMeasuredMiddle) {
      hasMeasuredMiddle = true;
      return Promise.resolve(page);
    }
    return new Promise((resolve) => waiting.push(() => resolve(page)));
  });
  async function finishMeasuring() {
    while (waiting.length > 0) {
      await act(async () => waiting.splice(0).forEach((finish) => finish()));
    }
  }
  return { pdf: { numPages, getPage } as unknown as PDFDocumentProxy, finishMeasuring };
}

function renderPages(pdf: PDFDocumentProxy, currentPage = 1) {
  const viewport = createRef<HTMLDivElement>();
  const scrollBy = vi.fn();
  const view = render(
    <div
      ref={(element) => {
        viewport.current = element;
        if (element) {
          element.scrollBy = scrollBy;
        }
      }}
    >
      <PdfPages
        pdf={pdf}
        viewport={viewport}
        width={PAGE_WIDTH}
        zoom={100}
        currentPage={currentPage}
        onVisiblePageChange={() => {}}
        onTextLayerRender={() => {}}
        failure={<p>Failed</p>}
      />
    </div>,
  );
  const heightOf = (page: number) =>
    view.container.querySelector<HTMLElement>(`[data-page="${page}"]`)?.style.height;
  return { scrollBy, heightOf };
}

test("shows pages before every page is measured", async () => {
  const { pdf } = makePdf({}, 600);
  const { heightOf } = renderPages(pdf);

  expect(await screen.findByText("Page 1")).toBeInTheDocument();
  expect(heightOf(600)).toBe("200px");
});

test("corrects pages of another size and keeps the current page in place", async () => {
  const { pdf, finishMeasuring } = makePdf({ 1: 150 }, 120);
  const { scrollBy, heightOf } = renderPages(pdf, 3);
  await screen.findByText("Page 3");

  await finishMeasuring();

  expect(heightOf(1)).toBe("150px");
  expect(heightOf(120)).toBe("200px");
  expect(scrollBy).toHaveBeenCalledWith(0, -50);
});

test("says so when the pages can't be measured", async () => {
  const pdf = { numPages: 3, getPage: () => Promise.reject(new Error("broken")) } as unknown as PDFDocumentProxy;
  renderPages(pdf);

  expect(await screen.findByText("Failed")).toBeInTheDocument();
});
