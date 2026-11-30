"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Document, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";

import { Button } from "@/components/ui/button";
import { highlightPdfPage, readPdfPageText } from "../utils/pdf-matches";
import { PdfPages, scrollToPage } from "./pdf-pages";
import { PdfSearch } from "./pdf-search";
import { PdfToolbar } from "./pdf-toolbar";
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
  const pageRef = useRef(1);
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
    const layers = content.current?.querySelectorAll(".react-pdf__Page__textContent") ?? [];
    if (!query || typeof Highlight === "undefined") {
      return;
    }
    const highlight = new Highlight();
    for (const layer of layers) {
      for (const range of highlightPdfPage(layer, query)) {
        highlight.add(range);
      }
    }
    CSS.highlights?.set("pdf-match", highlight);
  }, [query]);

  useEffect(() => {
    syncHighlights();
    return () => { CSS.highlights?.delete("pdf-match"); };
  }, [syncHighlights]);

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

  const showPage = useCallback((number: number, save: boolean) => {
    const isSamePage = number === pageRef.current;
    if (isSamePage) return;
    pageRef.current = number;
    setPage(number);
    onContextChange(null);
    if (save) onPageChange(number);
  }, [onContextChange, onPageChange]);

  const goToPage = useCallback((number: number, save = true) => {
    showPage(number, save);
    if (viewport.current) scrollToPage(viewport.current, number);
  }, [showPage]);

  const followScroll = useCallback((number: number) => showPage(number, true), [showPage]);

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
          ref={viewport} tabIndex={0} role="region" aria-label="PDF pages"
          className="min-h-24 flex-1 overflow-auto px-3 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-fg-muted sm:px-6"
        >
          <div ref={content} className="flex w-max min-w-full justify-center py-6">
            <Document
              file={file}
              options={options}
              suspense={false}
              onLoadSuccess={(loaded) => {
                const restored = Math.min(startingPage.current, loaded.numPages);
                pageRef.current = restored;
                setPage(restored);
                setPdf(loaded);
              }}
              onLoadError={() => setFailed(true)}
              onPassword={() => setFailed(true)}
              loading={<p role="status" className="text-fg-muted">Loading PDF…</p>}
              error={failure}
            >
              {pdf && width > 0 && (
                <PdfPages
                  pdf={pdf}
                  viewport={viewport}
                  width={width}
                  zoom={zoom}
                  currentPage={page}
                  onVisiblePageChange={followScroll}
                  onTextLayerRender={syncHighlights}
                  failure={failure}
                />
              )}
            </Document>
          </div>
          <div aria-hidden="true" style={{ height: controlsHeight }} />
        </div>
        {pdf && (
          <div ref={controls} className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-1.5 px-1 pt-1.5 pb-3 sm:px-2 sm:pb-4">
            <SelectionControl content={content} isPdf onCapture={onCapture} />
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
            <PdfToolbar
              className={floatingPanel}
              page={page}
              numPages={pdf.numPages}
              goToPage={goToPage}
              zoom={zoom}
              setZoom={setZoom}
              searchOpen={searchOpen}
              toggleSearch={() => setSearchOpen(!searchOpen)}
              searchToggle={searchToggle}
            />
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
