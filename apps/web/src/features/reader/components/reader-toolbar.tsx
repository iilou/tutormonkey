"use client";

import { ChevronLeft, ChevronRight, Minus, Plus, Search } from "lucide-react";
import { type FormEvent, type KeyboardEvent, type ReactNode, type RefObject, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/utils/cn";

import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../utils/zoom";
import { DockButton } from "./dock-button";

const wording = {
  page: { unit: "page", Unit: "Page", group: "PDF controls", find: "Find in PDF", search: "reader-pdf-search" },
  slide: { unit: "slide", Unit: "Slide", group: "Slide controls", find: "Find in slides", search: "reader-slide-search" },
};

type ReaderToolbarProps = {
  isOpen: boolean;
  unit: "page" | "slide";
  page: number;
  numPages: number;
  goToPage: (page: number) => void;
  zoom: number;
  setZoom: (zoom: number) => void;
  searchOpen: boolean;
  toggleSearch: () => void;
  searchToggle: RefObject<HTMLButtonElement | null>;
  children?: ReactNode;
};

export function ReaderToolbar({
  isOpen,
  unit,
  page,
  numPages,
  goToPage,
  zoom,
  setZoom,
  searchOpen,
  toggleSearch,
  searchToggle,
  children,
}: ReaderToolbarProps) {
  const words = wording[unit];

  return (
    <div
      role="group"
      aria-label={words.group}
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={cn(
        "grid min-w-0 grid-cols-[0fr] opacity-0 blur-sm",
        "transition-[grid-template-columns,opacity,filter] duration-[420ms,200ms,240ms] ease-out-soft",
        isOpen && "grid-cols-[1fr] opacity-100 blur-none",
      )}
    >
      <div className="flex min-w-0 items-center overflow-x-auto [scrollbar-width:none] *:shrink-0">
        <DockButton label={`Previous ${words.unit}`} disabled={page <= 1} onClick={() => goToPage(page - 1)}>
          <ChevronLeft />
        </DockButton>
        <PageField label={words.Unit} page={page} numPages={numPages} goToPage={goToPage} />
        <DockButton label={`Next ${words.unit}`} disabled={page >= numPages} onClick={() => goToPage(page + 1)}>
          <ChevronRight />
        </DockButton>
        <DockButton
          label="Zoom out"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => setZoom(zoom - ZOOM_STEP)}
          className="@lg:ml-3"
        >
          <Minus />
        </DockButton>
        <output aria-label="Zoom" className="hidden w-11 text-center text-sm text-fg-secondary tabular-nums @lg:block">
          {zoom}%
        </output>
        <DockButton label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom(zoom + ZOOM_STEP)}>
          <Plus />
        </DockButton>
        <DockButton
          ref={searchToggle}
          label={words.find}
          aria-controls={words.search}
          aria-expanded={searchOpen}
          className={cn("@lg:ml-3", searchOpen && "bg-active text-fg")}
          onClick={toggleSearch}
        >
          <Search />
        </DockButton>
        {children}
      </div>
    </div>
  );
}

type PageFieldProps = {
  label: string;
  page: number;
  numPages: number;
  goToPage: (page: number) => void;
};

function PageField({ label, page, numPages, goToPage }: PageFieldProps) {
  const [typedPage, setTypedPage] = useState(String(page));
  const [shownPage, setShownPage] = useState(page);
  const isCancelling = useRef(false);

  if (page !== shownPage) {
    setShownPage(page);
    setTypedPage(String(page));
  }

  function goToTypedPage() {
    const target = Number(typedPage);
    const isValidPage = Number.isInteger(target) && target >= 1 && target <= numPages;
    if (!isValidPage) {
      setTypedPage(String(page));
      return;
    }
    if (target !== page) {
      goToPage(target);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    goToTypedPage();
  }

  function leaveField() {
    if (isCancelling.current) {
      isCancelling.current = false;
      setTypedPage(String(page));
      return;
    }
    goToTypedPage();
  }

  // Runs before the reader's own Escape handler, which moves focus out of this field.
  function cancelOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      isCancelling.current = true;
    }
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex items-center gap-1.5 px-1 text-sm whitespace-nowrap text-fg-muted tabular-nums"
    >
      <Input
        variant="bare"
        type="number"
        aria-label={label}
        min={1}
        max={numPages}
        value={typedPage}
        onChange={(event) => setTypedPage(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={leaveField}
        onKeyDownCapture={cancelOnEscape}
        style={{ width: `calc(${String(numPages).length}ch + 0.75rem)` }}
        className="h-7 rounded-lg px-1.5 text-right text-base font-medium [appearance:textfield] focus-visible:ring-1 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <span>of {numPages}</span>
    </form>
  );
}
