"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Document, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";

import { LoadError } from "@/components/ui/load-error";
import { highlightPdfPage, readPdfPageText } from "../utils/pdf-matches";
import { PdfSearch } from "./pdf-search";
import { ReaderControls } from "./reader-controls";
import { BelowHeader } from "./below-header";
import { findPage, PdfPages, scrollToSpot } from "./pdf-pages";
import { measureOffset, type PageSpot } from "../utils/page-spot";
import { READER_EXCERPT_LENGTH } from "../utils/reader-excerpt";
import type { ApplyReaderJump } from "../utils/reader-jump";
import type { ReaderPassage } from "@/types/api";

const assets = `/pdfjs/${pdfjs.version}/`;
pdfjs.GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.mjs`;
const worker = new pdfjs.PDFWorker();

const options = {
  worker,
  cMapUrl: `${assets}cmaps/`,
  standardFontDataUrl: `${assets}standard_fonts/`,
  wasmUrl: `${assets}wasm/`,
  iccUrl: `${assets}iccs/`,
  isEvalSupported: false,
  maxImageSize: 32_000_000,
};

export function PdfReader({
  bytes, onRetry, onCapture, onContextChange, onPageChange, jump, applyJump,
}: {
  bytes: Uint8Array<ArrayBuffer>;
  onRetry: () => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  onPageChange?: (page: number, pageCount: number | null) => void;
  jump: { page: number; offset?: number } | null;
  applyJump: ApplyReaderJump;
}) {
  const file = useMemo(() => new Blob([bytes], { type: "application/pdf" }), [bytes]);
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const pageRef = useRef(1);
  const spot = useRef<PageSpot>({ page: 1, offset: 0 });
  const [width, setWidth] = useState(0);
  const [controlsHeight, setControlsHeight] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [query, setQuery] = useState("");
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

  useEffect(() => {
    onPageChange?.(page, pdf?.numPages ?? null);
  }, [onPageChange, page, pdf]);

  const showPage = useCallback((number: number) => {
    const isSamePage = number === pageRef.current;
    if (isSamePage) return;
    pageRef.current = number;
    setPage(number);
    onContextChange(null);
  }, [onContextChange]);

  const trackSpot = useCallback(() => {
    const holder = viewport.current && findPage(viewport.current, pageRef.current);
    if (viewport.current && holder) {
      spot.current = { page: pageRef.current, offset: measureOffset(viewport.current, holder) };
    }
  }, []);

  const followVisiblePage = useCallback((number: number) => {
    showPage(number);
    trackSpot();
  }, [showPage, trackSpot]);

  const goToPage = useCallback((number: number, offset = 0) => {
    showPage(number);
    spot.current = { page: number, offset };
    if (viewport.current) scrollToSpot(viewport.current, spot.current);
  }, [showPage]);

  useEffect(() => {
    if (!pdf || !jump) return;
    applyJump(jump, () => {
      if (!Number.isInteger(jump.page) || jump.page < 1 || jump.page > pdf.numPages) return false;
      goToPage(jump.page, jump.offset);
      viewport.current?.focus({ preventScroll: true });
      viewport.current?.scrollIntoView({ block: "nearest" });
      return true;
    });
  }, [applyJump, goToPage, jump, pdf]);

  const failure = useMemo(
    () => <LoadError message="Couldn’t render this PDF." onRetry={onRetry} className="m-5" />,
    [onRetry],
  );

  if (failed) {
    return <BelowHeader>{failure}</BelowHeader>;
  }

  return (
    <ErrorBoundary fallback={<BelowHeader>{failure}</BelowHeader>}>
      <div ref={root} className="relative isolate flex min-h-0 flex-1 flex-col">
        <div
          ref={viewport} tabIndex={0} role="region" aria-label="PDF pages" data-reader-scroll onScroll={trackSpot}
          className="min-h-24 flex-1 quiet-scrollbar scroll-pt-(--header-height,0px) overflow-auto px-3 [overflow-anchor:none] focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-fg-muted sm:px-6"
        >
          <div ref={content} className="flex w-max min-w-full justify-center pt-[calc(1.5rem+var(--header-height,0px))] pb-6">
            <Document
              className="grow"
              file={file}
              options={options}
              suspense={false}
              onLoadSuccess={setPdf}
              onLoadError={() => setFailed(true)}
              onPassword={() => setFailed(true)}
              loading={<p role="status" className="text-center text-fg-muted">Loading PDF…</p>}
              error={failure}
            >
              {pdf && width > 0 && (
                <PdfPages
                  pdf={pdf}
                  viewport={viewport}
                  spot={spot}
                  width={width}
                  zoom={zoom}
                  currentPage={page}
                  onVisiblePageChange={followVisiblePage}
                  onTextLayerRender={syncHighlights}
                  onRetry={onRetry}
                />
              )}
            </Document>
          </div>
          <div aria-hidden="true" style={{ height: controlsHeight }} />
        </div>
        {pdf && (
          <ReaderControls
            unit="page"
            page={page}
            numPages={pdf.numPages}
            spot={spot}
            goToPage={goToPage}
            zoom={zoom}
            setZoom={setZoom}
            content={content}
            keyTarget={root}
            onCapture={onCapture}
            onHeightChange={setControlsHeight}
            renderSearch={(inputRef) => (
              <PdfSearch document={pdf} page={page} goToPage={goToPage} highlight={setQuery} inputRef={inputRef} />
            )}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
