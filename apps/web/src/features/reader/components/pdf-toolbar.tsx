"use client";

import { type FormEvent, type RefObject, useState } from "react";

import { ChevronLeft, ChevronRight, Minus, Plus, Search } from "lucide-react";

import { Button, IconButton } from "@/components/ui/button";

export function PdfToolbar({
  className, page, numPages, goToPage, zoom, setZoom, searchOpen, toggleSearch, searchToggle,
}: {
  className: string;
  page: number;
  numPages: number;
  goToPage: (page: number) => void;
  zoom: number;
  setZoom: (zoom: number) => void;
  searchOpen: boolean;
  toggleSearch: () => void;
  searchToggle: RefObject<HTMLButtonElement | null>;
}) {
  const [pageInput, setPageInput] = useState(String(page));
  const [shownPage, setShownPage] = useState(page);

  if (page !== shownPage) {
    setShownPage(page);
    setPageInput(String(page));
  }

  function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = Number(pageInput);
    const isValidPage = Number.isInteger(target) && target >= 1 && target <= numPages;
    if (isValidPage) {
      goToPage(target);
    }
  }

  return (
    <div className={`${className} flex flex-wrap items-center justify-center gap-0.5 p-1`} aria-label="PDF controls" role="group">
      <IconButton label="Previous page" size="sm" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
        <ChevronLeft />
      </IconButton>
      <form onSubmit={submitPage} className="flex items-center gap-1 text-xs whitespace-nowrap text-fg-muted tabular-nums">
        <label htmlFor="pdf-page-number" className="sr-only">Page</label>
        <input
          type="number" id="pdf-page-number" min={1} max={numPages}
          required value={pageInput} onChange={(event) => setPageInput(event.target.value)}
          className="h-7 w-9 rounded-control bg-transparent text-center text-fg [appearance:textfield] hover:bg-hover focus-visible:bg-hover focus-visible:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span>/ {numPages}</span>
        <Button type="submit" variant="ghost" size="sm" className="px-1.5 font-sans">Go</Button>
      </form>
      <IconButton label="Next page" size="sm" disabled={page >= numPages} onClick={() => goToPage(page + 1)}>
        <ChevronRight />
      </IconButton>
      <div className="flex items-center gap-0.5 border-s border-line ps-1">
        <IconButton label="Zoom out" size="sm" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}>
          <Minus />
        </IconButton>
        <output aria-label="Zoom" className="min-w-10 text-center text-xs text-fg-muted tabular-nums">
          {zoom}%
        </output>
        <IconButton label="Zoom in" size="sm" disabled={zoom >= 200} onClick={() => setZoom(zoom + 25)}>
          <Plus />
        </IconButton>
        <IconButton
          ref={searchToggle} label="Find in PDF" size="sm"
          aria-controls="reader-pdf-search" aria-expanded={searchOpen}
          onClick={toggleSearch}
        >
          <Search />
        </IconButton>
      </div>
    </div>
  );
}
