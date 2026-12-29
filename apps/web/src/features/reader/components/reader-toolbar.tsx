"use client";

import { type FormEvent, type ReactNode, type Ref, type RefObject, useState } from "react";

import { ChevronLeft, ChevronRight, Minus, Plus, Search } from "lucide-react";

import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Surface, SurfaceDivider } from "@/components/ui/surface";
import { cn } from "@/utils/cn";

import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../utils/zoom";

const wording = {
  page: { unit: "page", Unit: "Page", group: "PDF controls", find: "Find in PDF", search: "reader-pdf-search" },
  slide: { unit: "slide", Unit: "Slide", group: "Slide controls", find: "Find in slides", search: "reader-slide-search" },
};

export function ReaderToolbar({
  unit, page, numPages, goToPage, zoom, setZoom, searchOpen, toggleSearch, searchToggle, onTypingChange, ref, children,
}: {
  ref?: Ref<HTMLElement>;
  unit: "page" | "slide";
  page: number;
  numPages: number;
  goToPage: (page: number) => void;
  zoom: number;
  setZoom: (zoom: number) => void;
  searchOpen: boolean;
  toggleSearch: () => void;
  searchToggle: RefObject<HTMLButtonElement | null>;
  onTypingChange?: (isTyping: boolean) => void;
  children?: ReactNode;
}) {
  const words = wording[unit];
  const inputId = `reader-${unit}-number`;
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
    <Surface
      ref={ref}
      tabIndex={-1}
      variant="floating"
      isRow
      padding="xs"
      role="group"
      aria-label={words.group}
      className="pointer-events-auto max-w-full animate-rise-in flex-wrap justify-center gap-0.5 outline-none"
    >
      <IconButton label={`Previous ${words.unit}`} size="sm" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
        <ChevronLeft />
      </IconButton>
      <form onSubmit={submitPage} className="flex items-center gap-1 font-mono text-xs whitespace-nowrap text-fg-muted tabular-nums">
        <label htmlFor={inputId} className="sr-only">{words.Unit}</label>
        <Input
          variant="bare"
          type="number" id={inputId} min={1} max={numPages}
          required value={pageInput} onChange={(event) => setPageInput(event.target.value)}
          onFocus={() => onTypingChange?.(true)} onBlur={() => onTypingChange?.(false)}
          className="w-10 px-0 text-center text-base [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span>/ {numPages}</span>
        <Button type="submit" variant="ghost" size="sm" className="rounded-control px-2">Go</Button>
      </form>
      <IconButton label={`Next ${words.unit}`} size="sm" disabled={page >= numPages} onClick={() => goToPage(page + 1)}>
        <ChevronRight />
      </IconButton>
      <SurfaceDivider />
      <div className="flex items-center gap-0.5">
        <IconButton label="Zoom out" size="sm" disabled={zoom <= MIN_ZOOM} onClick={() => setZoom(zoom - ZOOM_STEP)}>
          <Minus />
        </IconButton>
        <output aria-label="Zoom" className="min-w-11 text-center font-mono text-xs text-fg-muted tabular-nums">
          {zoom}%
        </output>
        <IconButton label="Zoom in" size="sm" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom(zoom + ZOOM_STEP)}>
          <Plus />
        </IconButton>
        <IconButton
          ref={searchToggle} label={words.find} size="sm"
          aria-controls={words.search} aria-expanded={searchOpen}
          className={cn(searchOpen && "bg-active text-fg [&_svg]:text-fg")}
          onClick={toggleSearch}
        >
          <Search />
        </IconButton>
        {children}
      </div>
    </Surface>
  );
}
