"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";

import { ChevronLeft, ChevronRight, Minus, Plus, Search } from "lucide-react";

import { Button, IconButton } from "@/components/ui/button";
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

const floatingPanel = "pointer-events-auto max-w-full rounded-floating border border-line-strong bg-surface-elevated shadow-floating";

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
    <div role="alert" className="m-6 space-y-3">
      <p className="text-danger">Couldn’t render this PDF.</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );

  if (failed) {
    return failure;
  }

  return (
    <ErrorBoundary fallback={failure}>
      <div className="relative isolate flex min-h-0 flex-1 flex-col">
        <div
          ref={viewport} tabIndex={0} role="region" aria-label="PDF page"
          className="min-h-24 flex-1 overflow-auto px-3 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-fg-muted sm:px-6"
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
              loading={<p role="status" className="text-fg-muted">Loading PDF…</p>}
              error={failure}
            >
              {pdf && width > 0 && (
                <Page
                  key={page}
                  pageNumber={page}
                  width={width}
                  scale={zoom / 100}
                  className="document-page bg-document"
                  devicePixelRatio={Math.min(window.devicePixelRatio, 2)}
                  renderAnnotationLayer={false}
                  onRenderTextLayerSuccess={syncHighlights}
                  loading={<p role="status" className="text-fg-muted">Loading page…</p>}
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
              className={`${floatingPanel} p-2`}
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
            <div className={`${floatingPanel} flex flex-wrap items-center justify-center gap-0.5 p-1`} aria-label="PDF controls" role="group">
              <IconButton label="Previous page" size="sm" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
                <ChevronLeft />
              </IconButton>
              <form onSubmit={submitPage} className="flex items-center gap-1 font-mono text-xs whitespace-nowrap text-fg-muted tabular-nums">
                <label htmlFor="pdf-page-number" className="sr-only">Page</label>
                <input
                  type="number" id="pdf-page-number" min={1} max={pdf.numPages}
                  required value={pageInput} onChange={(event) => setPageInput(event.target.value)}
                  className="h-7 w-9 rounded-control bg-transparent text-center text-fg [appearance:textfield] hover:bg-hover focus-visible:bg-hover focus-visible:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span>/ {pdf.numPages}</span>
                <Button type="submit" variant="ghost" size="sm" className="px-1.5 font-sans">Go</Button>
              </form>
              <IconButton label="Next page" size="sm" disabled={page >= pdf.numPages} onClick={() => goToPage(page + 1)}>
                <ChevronRight />
              </IconButton>
              <div className="flex items-center gap-0.5 border-s border-line ps-1">
                <IconButton label="Zoom out" size="sm" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}>
                  <Minus />
                </IconButton>
                <output aria-label="Zoom" className="min-w-10 text-center font-mono text-xs text-fg-muted tabular-nums">
                  {zoom}%
                </output>
                <IconButton label="Zoom in" size="sm" disabled={zoom >= 200} onClick={() => setZoom(zoom + 25)}>
                  <Plus />
                </IconButton>
                <IconButton
                  ref={searchToggle} label="Find in PDF" size="sm"
                  aria-controls="reader-pdf-search" aria-expanded={searchOpen}
                  onClick={() => setSearchOpen(!searchOpen)}
                >
                  <Search />
                </IconButton>
              </div>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
