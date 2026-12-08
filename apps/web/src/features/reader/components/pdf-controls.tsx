"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";

import type { ReaderPassage } from "@/types/api";

import { PdfSearch } from "./pdf-search";
import { PdfToolbar } from "./pdf-toolbar";
import { SelectionControl } from "./selection-control";

const floatingPanel = "pointer-events-auto max-w-full rounded-floating border border-line-strong bg-surface-elevated shadow-floating";

type PdfControlsProps = {
  pdf: PDFDocumentProxy;
  page: number;
  goToPage: (page: number) => void;
  zoom: number;
  setZoom: (zoom: number) => void;
  content: RefObject<HTMLElement | null>;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onSearchChange: (query: string) => void;
  onHeightChange: (height: number) => void;
};

export function PdfControls({
  pdf,
  page,
  goToPage,
  zoom,
  setZoom,
  content,
  onCapture,
  onSearchChange,
  onHeightChange,
}: PdfControlsProps) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const element = controls.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(() => onHeightChange(Math.ceil(element.getBoundingClientRect().height)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [onHeightChange]);

  useEffect(() => {
    if (isSearchOpen) {
      searchInput.current?.focus();
    }
  }, [isSearchOpen]);

  function closeSearchOnEscape(event: KeyboardEvent) {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    setIsSearchOpen(false);
    searchToggle.current?.focus();
  }

  return (
    <div
      ref={controls}
      className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-1.5 px-1 pt-1.5 pb-3 sm:px-2 sm:pb-4"
    >
      <SelectionControl content={content} isPdf onCapture={onCapture} />
      <div
        id="reader-pdf-search"
        hidden={!isSearchOpen}
        className={`${floatingPanel} p-2`}
        onKeyDown={closeSearchOnEscape}
      >
        <PdfSearch document={pdf} page={page} goToPage={goToPage} highlight={onSearchChange} inputRef={searchInput} />
      </div>
      <PdfToolbar
        className={floatingPanel}
        page={page}
        numPages={pdf.numPages}
        goToPage={goToPage}
        zoom={zoom}
        setZoom={setZoom}
        searchOpen={isSearchOpen}
        toggleSearch={() => setIsSearchOpen(!isSearchOpen)}
        searchToggle={searchToggle}
      />
    </div>
  );
}
