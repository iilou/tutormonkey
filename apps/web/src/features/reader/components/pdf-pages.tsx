"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

import { growthAbovePage, pagesToMount, pickVisiblePage } from "../utils/pdf-pages";
import { PdfPage } from "./pdf-page";

const PAGE_GAP = 24;
const MEASURED_AT_ONCE = 50;
const VISIBLE_THRESHOLDS = [0, 0.25, 0.5, 0.75, 1];

export function PdfPages({
  pdf, viewport, width, zoom, currentPage, onVisiblePageChange, onTextLayerRender, failure,
}: {
  pdf: PDFDocumentProxy;
  viewport: RefObject<HTMLDivElement | null>;
  width: number;
  zoom: number;
  currentPage: number;
  onVisiblePageChange: (page: number) => void;
  onTextLayerRender: () => void;
  failure: ReactNode;
}) {
  const { ratios, hasFailed } = usePageRatios(pdf);
  const hasRatios = ratios !== null;
  const pages = useRef<HTMLDivElement>(null);
  const shownRatios = useRef<number[] | null>(null);
  const anchorPage = useRef(currentPage);
  const [nearby, setNearby] = useState(() => new Set([currentPage]));
  const scale = zoom / 100;
  const pageWidth = width * scale;

  useLayoutEffect(() => {
    anchorPage.current = currentPage;
  }, [currentPage]);

  useLayoutEffect(() => {
    if (hasRatios && viewport.current) {
      scrollToPage(viewport.current, anchorPage.current);
    }
  }, [hasRatios, viewport, width, zoom]);

  useLayoutEffect(() => {
    if (ratios && shownRatios.current && viewport.current) {
      viewport.current.scrollBy(0, growthAbovePage(shownRatios.current, ratios, anchorPage.current) * pageWidth);
    }
    shownRatios.current = ratios;
  }, [ratios, viewport, pageWidth]);

  useEffect(() => {
    const root = viewport.current;
    if (!hasRatios || !root) return;
    const observer = new IntersectionObserver((entries) => {
      setNearby((previous) => {
        const next = new Set(previous);
        for (const entry of entries) {
          const page = pageOf(entry.target);
          if (entry.isIntersecting) next.add(page);
          else next.delete(page);
        }
        return next;
      });
    }, { root, rootMargin: "100% 0px" });
    observePages(observer, pages.current);
    return () => observer.disconnect();
  }, [hasRatios, viewport]);

  useEffect(() => {
    const root = viewport.current;
    if (!hasRatios || !root) return;
    const shares = new Map<number, number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        shares.set(pageOf(entry.target), entry.intersectionRatio);
      }
      const visible = pickVisiblePage(shares);
      if (visible !== null) onVisiblePageChange(visible);
    }, { root, threshold: VISIBLE_THRESHOLDS });
    observePages(observer, pages.current);
    return () => observer.disconnect();
  }, [hasRatios, viewport, onVisiblePageChange]);

  if (hasFailed) {
    return failure;
  }

  if (!ratios) {
    return <p role="status" className="text-center text-fg-muted">Loading pages…</p>;
  }

  const mounted = pagesToMount(nearby, pdf.numPages, 1);

  return (
    <div ref={pages} className="flex flex-col items-center" style={{ gap: PAGE_GAP }}>
      {ratios.map((ratio, index) => (
        <PdfPage
          key={index}
          number={index + 1}
          ratio={ratio}
          width={width}
          scale={scale}
          isMounted={mounted.has(index + 1)}
          onTextLayerRender={onTextLayerRender}
          failure={failure}
        />
      ))}
    </div>
  );
}

function observePages(observer: IntersectionObserver, pages: HTMLElement | null) {
  for (const page of pages?.children ?? []) {
    observer.observe(page);
  }
}

export function scrollToPage(viewport: HTMLElement, page: number) {
  const holder = viewport.querySelector(`[data-page="${page}"]`);
  if (!holder) return;
  const offset = holder.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
  viewport.scrollTop += offset - PAGE_GAP;
}

function usePageRatios(pdf: PDFDocumentProxy) {
  const [ratios, setRatios] = useState<number[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let isCurrent = true;

    async function measure() {
      const middleRatio = await readPageRatio(pdf, Math.ceil(pdf.numPages / 2));
      const estimate = new Array<number>(pdf.numPages).fill(middleRatio);
      if (isCurrent) {
        setRatios(estimate);
      }

      const measured: number[] = [];
      while (isCurrent && measured.length < pdf.numPages) {
        const batchLength = Math.min(MEASURED_AT_ONCE, pdf.numPages - measured.length);
        const firstPage = measured.length + 1;
        const batch = Array.from({ length: batchLength }, (_, index) => readPageRatio(pdf, firstPage + index));
        measured.push(...(await Promise.all(batch)));
      }
      const isEstimateWrong = measured.some((ratio) => ratio !== middleRatio);
      if (isCurrent && isEstimateWrong) {
        setRatios(measured);
      }
    }

    measure().catch(() => {
      if (isCurrent) {
        setHasFailed(true);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [pdf]);

  return { ratios, hasFailed };
}

async function readPageRatio(pdf: PDFDocumentProxy, number: number) {
  const page = await pdf.getPage(number);
  const { width, height } = page.getViewport({ scale: 1 });
  return height / width;
}

function pageOf(element: Element) {
  return Number((element as HTMLElement).dataset.page);
}
