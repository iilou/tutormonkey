"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Page } from "react-pdf";

import { pagesToMount, pickVisiblePage } from "../utils/pdf-pages";

const PAGE_GAP = 24;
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
  const ratios = usePageRatios(pdf);
  const holders = useRef(new Map<number, HTMLDivElement>());
  const anchorPage = useRef(currentPage);
  const [nearby, setNearby] = useState(() => new Set([currentPage]));
  const scale = zoom / 100;

  useLayoutEffect(() => {
    anchorPage.current = currentPage;
  }, [currentPage]);

  useLayoutEffect(() => {
    if (ratios && viewport.current) {
      scrollToPage(viewport.current, anchorPage.current);
    }
  }, [ratios, viewport, width, zoom]);

  useEffect(() => {
    const root = viewport.current;
    if (!ratios || !root) return;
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
    holders.current.forEach((holder) => observer.observe(holder));
    return () => observer.disconnect();
  }, [ratios, viewport]);

  useEffect(() => {
    const root = viewport.current;
    if (!ratios || !root) return;
    const shares = new Map<number, number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        shares.set(pageOf(entry.target), entry.intersectionRatio);
      }
      const visible = pickVisiblePage(shares);
      if (visible !== null) onVisiblePageChange(visible);
    }, { root, threshold: VISIBLE_THRESHOLDS });
    holders.current.forEach((holder) => observer.observe(holder));
    return () => observer.disconnect();
  }, [ratios, viewport, onVisiblePageChange]);

  if (!ratios) {
    return <p role="status" className="text-fg-muted">Loading pages…</p>;
  }

  const sizesFailed = ratios.length === 0;
  if (sizesFailed) {
    return failure;
  }

  const mounted = pagesToMount(nearby, pdf.numPages, 1);
  const pageWidth = width * scale;

  return (
    <div className="flex flex-col items-center" style={{ gap: PAGE_GAP }}>
      {ratios.map((ratio, index) => {
        const number = index + 1;
        return (
          <div
            key={number}
            data-page={number}
            ref={(holder) => {
              if (holder) holders.current.set(number, holder);
              else holders.current.delete(number);
            }}
            className="bg-document"
            style={{ width: pageWidth, height: pageWidth * ratio }}
          >
            {mounted.has(number) && (
              <Page
                pageNumber={number}
                width={width}
                scale={scale}
                className="document-page bg-document"
                devicePixelRatio={Math.min(window.devicePixelRatio, 2)}
                renderAnnotationLayer={false}
                onRenderTextLayerSuccess={onTextLayerRender}
                loading={null}
                error={failure}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function scrollToPage(viewport: HTMLElement, page: number) {
  const holder = viewport.querySelector(`[data-page="${page}"]`);
  if (!holder) return;
  const offset = holder.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
  viewport.scrollTop += offset - PAGE_GAP;
}

function usePageRatios(pdf: PDFDocumentProxy) {
  const [ratios, setRatios] = useState<number[] | null>(null);

  useEffect(() => {
    let current = true;
    void readPageRatios(pdf).then(
      (loaded) => {
        if (current) setRatios(loaded);
      },
      () => {
        if (current) setRatios([]);
      },
    );
    return () => { current = false; };
  }, [pdf]);

  return ratios;
}

async function readPageRatios(pdf: PDFDocumentProxy) {
  const numbers = Array.from({ length: pdf.numPages }, (_, index) => index + 1);
  return Promise.all(numbers.map(async (number) => {
    const page = await pdf.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    return height / width;
  }));
}

function pageOf(element: Element) {
  return Number((element as HTMLElement).dataset.page);
}
