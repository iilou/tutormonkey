"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";

import { PdfSearch } from "@/features/reader/pdf-search";
import { highlightPdfPage, readPdfPageText } from "@/features/reader/pdf-matches";
import { type ReaderLocation, type ReaderPassage, READER_EXCERPT_LENGTH } from "@/features/reader/reader-context";
import { SelectionControl } from "@/features/reader/selection-control";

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

const button = "rounded-md border bg-secondary px-2 py-1 text-sm disabled:opacity-60";

export function PdfReader({ bytes, initialPage, onPageChange, onRetry, onCapture, onContextChange, sourceJump }: {
  bytes: Uint8Array<ArrayBuffer>;
  initialPage: number;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  sourceJump: Extract<ReaderLocation, { kind: "pdf" }> | null;
}) {
  const file = useMemo(() => new Blob([bytes], { type: "application/pdf" }), [bytes]);
  const startingPage = useRef(initialPage);
  const handledJump = useRef<typeof sourceJump>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!viewport.current) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.min(800, Math.floor(entry.contentRect.width)));
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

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

  const goToPage = useCallback((number: number) => {
    setPage(number);
    setPageInput(String(number));
    viewport.current?.scrollTo(0, 0);
    if (number !== page) {
      onContextChange(null);
      onPageChange(number);
    }
  }, [onContextChange, onPageChange, page]);

  useEffect(() => {
    if (!pdf || !sourceJump || handledJump.current === sourceJump) return;
    handledJump.current = sourceJump;
    if (sourceJump.page <= pdf.numPages) {
      goToPage(sourceJump.page);
      viewport.current?.focus({ preventScroll: true });
      viewport.current?.scrollIntoView({ block: "nearest" });
    }
  }, [goToPage, pdf, sourceJump]);

  function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = Number(pageInput);
    if (pdf && Number.isInteger(target) && target >= 1 && target <= pdf.numPages) {
      goToPage(target);
    }
  }

  const failure = (
    <div role="alert" className="space-y-2">
      <p>Couldn’t render this PDF.</p>
      <button type="button" className={button} onClick={onRetry}>Try again</button>
    </div>
  );

  if (failed) {
    return failure;
  }

  return (
    <ErrorBoundary fallback={failure}>
      <div className="space-y-3">
        <style>{"::highlight(pdf-match) { background-color: #ffda66; color: #1a1a1a; }"}</style>
        {pdf && (
          <>
            <div className="flex flex-wrap items-center gap-2" aria-label="PDF controls" role="group">
              <button type="button" className={button} disabled={page <= 1}
                onClick={() => goToPage(page - 1)}>Previous page</button>
              <button type="button" className={button} disabled={page >= pdf.numPages}
                onClick={() => goToPage(page + 1)}>Next page</button>
              <form onSubmit={submitPage} className="flex items-center gap-2 text-sm">
                <label htmlFor="pdf-page-number">Page</label>
                <input
                  type="number" id="pdf-page-number" min={1} max={pdf.numPages}
                  required value={pageInput} onChange={(event) => setPageInput(event.target.value)}
                  className="w-17 rounded-md border border-input bg-background px-2 py-1"
                />
                <span>of {pdf.numPages}</span>
                <button className={button}>Go</button>
              </form>
              <button type="button" className={button} disabled={zoom <= 50}
                onClick={() => setZoom(zoom - 25)}>Zoom out</button>
              <output aria-label="Zoom" className="text-sm">{zoom}%</output>
              <button type="button" className={button} disabled={zoom >= 200}
                onClick={() => setZoom(zoom + 25)}>Zoom in</button>
            </div>
            <PdfSearch document={pdf} page={page} goToPage={goToPage} highlight={setQuery} />
            <SelectionControl key={page} content={content} page={page} onCapture={onCapture} />
          </>
        )}
        <div
          ref={viewport} tabIndex={0} role="region" aria-label="PDF page"
          className="max-h-[70dvh] min-h-24 overflow-auto rounded-md border bg-background focus-visible:outline-2 focus-visible:outline-ring"
        >
          <div ref={content} className="flex w-max min-w-full justify-center">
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
                  devicePixelRatio={Math.min(window.devicePixelRatio, 2)}
                  renderAnnotationLayer={false}
                  onRenderTextLayerSuccess={syncHighlights}
                  loading={<p role="status">Loading page…</p>}
                  error={failure}
                />
              )}
            </Document>
          </div>
        </div>
      </div>
    </ErrorBoundary>
  );
}
