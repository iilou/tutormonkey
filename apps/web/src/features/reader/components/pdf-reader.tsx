"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";

import { Icon } from "@/components/ui/icon";
import { highlightPdfPage, readPdfPageText } from "../utils/pdf-matches";
import { PdfSearch } from "./pdf-search";
import { READER_EXCERPT_LENGTH } from "../utils/reader-excerpt";
import type { ApplyReaderJump } from "../utils/reader-jump";
import { SelectionControl } from "./selection-control";
import type { ReaderPassage } from "@/types/api";

const assets = `/pdfjs/${pdfjs.version}/`;
pdfjs.GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.mjs`;

const options = {
  cMapUrl: `${assets}cmaps/`,
  standardFontDataUrl: `${assets}standard_fonts/`,
  wasmUrl: `${assets}wasm/`,
  iccUrl: `${assets}iccs/`,
  isEvalSupported: false,
  maxImageSize: 32_000_000,
};

const toolbarButton = "button size-8 min-h-8 px-0 hover:enabled:bg-accent";

export function PdfReader({
  bytes, initialPage, onPageChange, onRetry, onCapture, onContextChange, jump, applyJump,
}: {
  bytes: Uint8Array<ArrayBuffer>;
  initialPage: number;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  jump: { page: number } | null;
  applyJump: ApplyReaderJump;
}) {
  const file = useMemo(() => new Blob([bytes], { type: "application/pdf" }), [bytes]);
  const startingPage = useRef(initialPage);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [width, setWidth] = useState(0);
  const [controlsHeight, setControlsHeight] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!viewport.current) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.min(700, Math.floor(entry.contentRect.width)));
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const overlay = controls.current;
    if (!overlay) return;
    const observer = new ResizeObserver(() => setControlsHeight(Math.ceil(overlay.getBoundingClientRect().height)));
    observer.observe(overlay);
    return () => observer.disconnect();
  }, [pdf, failed]);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  const syncHighlights = useCallback(() => {
    CSS.highlights?.delete("pdf-match");
    const layer = content.current?.querySelector(".react-pdf__Page__textContent");
    if (!layer || !query || typeof Highlight === "undefined") {
      return;
    }
    CSS.highlights?.set("pdf-match", highlightPdfPage(layer, query));
  }, [query]);

  useEffect(() => {
    syncHighlights();
    return () => { CSS.highlights?.delete("pdf-match"); };
  }, [syncHighlights, page]);

  useEffect(() => {
    if (!pdf || failed) return;
    let current = true;
    void readPdfPageText(pdf, page, READER_EXCERPT_LENGTH).then(
      (text) => {
        if (current) onContextChange(text.trim() ? { kind: "pdf", page, text } : null);
      },
      () => {
        if (current) onContextChange(null);
      },
    );
    return () => { current = false; };
  }, [pdf, page, failed, onContextChange]);

  const goToPage = useCallback((number: number, save = true) => {
    setPage(number);
    setPageInput(String(number));
    viewport.current?.scrollTo(0, 0);
    if (number !== page) {
      onContextChange(null);
      if (save) onPageChange(number);
    }
  }, [onContextChange, onPageChange, page]);

  useEffect(() => {
    if (!pdf || !jump) return;
    applyJump(jump, () => {
      if (!Number.isInteger(jump.page) || jump.page < 1 || jump.page > pdf.numPages) return null;
      goToPage(jump.page, false);
      viewport.current?.focus({ preventScroll: true });
      viewport.current?.scrollIntoView({ block: "nearest" });
      return { page };
    });
  }, [applyJump, goToPage, jump, page, pdf]);

  function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = Number(pageInput);
    if (pdf && Number.isInteger(target) && target >= 1 && target <= pdf.numPages) {
      goToPage(target);
    }
  }

  const failure = (
    <div role="alert" className="m-5 space-y-2 text-sm">
      <p>Couldn’t render this PDF.</p>
      <button type="button" className="button button-secondary" onClick={onRetry}>Try again</button>
    </div>
  );

  if (failed) {
    return failure;
  }

  return (
    <ErrorBoundary fallback={failure}>
      <div className="relative isolate flex min-h-0 flex-1 flex-col">
        <style>{"::highlight(pdf-match) { background-color: #ffda66; color: #1a1a1a; }"}</style>
        <div
          ref={viewport} tabIndex={0} role="region" aria-label="PDF page"
          className="min-h-24 flex-1 overflow-auto px-3 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring sm:px-6"
        >
          <div ref={content} className="flex w-max min-w-full justify-center py-6">
            <Document
              file={file}
              options={options}
              suspense={false}
              onLoadSuccess={(loaded) => {
                const restored = Math.min(startingPage.current, loaded.numPages);
                setPage(restored);
                setPageInput(String(restored));
                setPdf(loaded);
              }}
              onLoadError={() => setFailed(true)}
              onPassword={() => setFailed(true)}
              loading={<p role="status">Loading PDF…</p>}
              error={failure}
            >
              {pdf && width > 0 && (
                <Page
                  key={page}
                  pageNumber={page}
                  width={width}
                  scale={zoom / 100}
                  className="shadow-sm ring-1 ring-border"
                  devicePixelRatio={Math.min(window.devicePixelRatio, 2)}
                  renderAnnotationLayer={false}
                  onRenderTextLayerSuccess={syncHighlights}
                  loading={<p role="status">Loading page…</p>}
                  error={failure}
                />
              )}
            </Document>
          </div>
          <div aria-hidden="true" style={{ height: controlsHeight }} />
        </div>
        {pdf && (
          <div ref={controls} className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-1.5 px-1 pt-1.5 pb-3 sm:px-2 sm:pb-4">
            <SelectionControl key={page} content={content} page={page} onCapture={onCapture} />
            <div
              id="reader-pdf-search"
              hidden={!searchOpen}
              className="pointer-events-auto max-w-full rounded-lg border bg-background/90 p-2 shadow-sm"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setSearchOpen(false);
                  searchToggle.current?.focus();
                }
              }}
            >
              <PdfSearch document={pdf} page={page} goToPage={goToPage} highlight={setQuery} inputRef={searchInput} />
            </div>
            <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center rounded-lg border bg-background/85 px-1 py-0.5 shadow-sm" aria-label="PDF controls" role="group">
              <button
                type="button" className={toolbarButton} aria-label="Previous page" title="Previous page"
                disabled={page <= 1} onClick={() => goToPage(page - 1)}
              >
                <Icon name="left" />
              </button>
              <form onSubmit={submitPage} className="flex items-center gap-1 whitespace-nowrap text-xs">
                <label htmlFor="pdf-page-number" className="sr-only">Page</label>
                <input
                  type="number" id="pdf-page-number" min={1} max={pdf.numPages}
                  required value={pageInput} onChange={(event) => setPageInput(event.target.value)}
                  className="h-7 w-10 rounded bg-transparent px-1 text-center [appearance:textfield] hover:bg-secondary [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span>of {pdf.numPages}</span>
                <button type="submit" className="button min-h-7 px-1 text-xs hover:bg-accent">Go</button>
              </form>
              <button
                type="button" className={toolbarButton} aria-label="Next page" title="Next page"
                disabled={page >= pdf.numPages} onClick={() => goToPage(page + 1)}
              >
                <Icon name="right" />
              </button>
              <div className="flex items-center border-s ps-1">
                <button
                  type="button" className={toolbarButton} aria-label="Zoom out" title="Zoom out"
                  disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}
                >
                  <Icon name="minus" />
                </button>
                <output aria-label="Zoom" className="min-w-9 text-center text-xs">{zoom}%</output>
                <button
                  type="button" className={toolbarButton} aria-label="Zoom in" title="Zoom in"
                  disabled={zoom >= 200} onClick={() => setZoom(zoom + 25)}
                >
                  <Icon name="plus" />
                </button>
                <button
                  ref={searchToggle} type="button" className={toolbarButton} aria-label="Find in PDF" title="Find in PDF"
                  aria-controls="reader-pdf-search" aria-expanded={searchOpen}
                  onClick={() => setSearchOpen(!searchOpen)}
                >
                  <Icon name="search" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
