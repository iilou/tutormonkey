"use client";

import { Ellipsis } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import type { ReaderPassage } from "@/types/api";
import { cn } from "@/utils/cn";

import { useControlsBar } from "../hooks/use-controls-bar";
import { useReaderKeys } from "../hooks/use-reader-keys";
import type { PageSpot } from "../utils/page-spot";
import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../utils/zoom";
import { BookmarkButton } from "./bookmark-button";
import { FloatingButton } from "./floating-button";
import { ReaderToolbar } from "./reader-toolbar";
import { SelectionControl } from "./selection-control";

type ReaderControlsProps = {
  unit: "page" | "slide";
  page: number;
  numPages: number;
  spot: RefObject<PageSpot>;
  goToPage: (page: number) => void;
  zoom: number;
  setZoom: (zoom: number) => void;
  content: RefObject<HTMLElement | null>;
  keyTarget: RefObject<HTMLElement | null>;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onHeightChange: (height: number) => void;
  renderSearch: (inputRef: RefObject<HTMLInputElement | null>) => ReactNode;
  toolbarExtra?: ReactNode;
};

export function ReaderControls({
  unit,
  page,
  numPages,
  spot,
  goToPage,
  zoom,
  setZoom,
  content,
  keyTarget,
  onCapture,
  onHeightChange,
  renderSearch,
  toolbarExtra,
}: ReaderControlsProps) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const { barRef, toggleRef, ...bar } = useControlsBar({ controls, reader: keyTarget, isSearchOpen });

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

  useReaderKeys(keyTarget, {
    previousPage: () => turnPage(page - 1),
    nextPage: () => turnPage(page + 1),
    zoomOut: () => changeZoom(zoom - ZOOM_STEP),
    zoomIn: () => changeZoom(zoom + ZOOM_STEP),
    openFind,
  });

  function turnPage(target: number) {
    const isInRange = target >= 1 && target <= numPages;
    if (isInRange) {
      goToPage(target);
    }
  }

  function changeZoom(target: number) {
    const isInRange = target >= MIN_ZOOM && target <= MAX_ZOOM;
    if (isInRange) {
      setZoom(target);
    }
  }

  function openFind() {
    bar.open();
    if (isSearchOpen) {
      searchInput.current?.focus();
      return;
    }
    setIsSearchOpen(true);
  }

  function closeSearchOnEscape(event: KeyboardEvent) {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    setIsSearchOpen(false);
    searchToggle.current?.focus();
  }

  function closeBarOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      setIsSearchOpen(false);
      bar.closeAndRefocus();
    }
  }

  let captureMode: "pdf" | "slides" = "pdf";
  let searchPanelId = "reader-pdf-search";
  if (unit === "slide") {
    captureMode = "slides";
    searchPanelId = "reader-slide-search";
  }

  return (
    <div
      ref={controls}
      className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-1.5 px-1 pt-1.5 pb-3 sm:px-2 sm:pb-4"
    >
      <SelectionControl content={content} mode={captureMode} onCapture={onCapture} />
      <div
        id={searchPanelId}
        hidden={!isSearchOpen}
        className="pointer-events-auto max-w-full p-2"
        onKeyDown={closeSearchOnEscape}
      >
        {renderSearch(searchInput)}
      </div>
      {bar.isShown && (
        <div className="flex max-w-full justify-center" onKeyDown={closeBarOnEscape}>
          <ReaderToolbar
            ref={barRef}
            unit={unit}
            page={page}
            numPages={numPages}
            goToPage={goToPage}
            zoom={zoom}
            setZoom={setZoom}
            searchOpen={isSearchOpen}
            toggleSearch={() => setIsSearchOpen(!isSearchOpen)}
            searchToggle={searchToggle}
            onTypingChange={bar.setIsTyping}
          >
            {toolbarExtra}
            <BookmarkButton unit={unit} page={page} spot={spot} isFloating={false} />
          </ReaderToolbar>
        </div>
      )}
      {!bar.isShown && (
        <div
          className={cn(
            "flex gap-2 self-end px-2 transition-transform duration-200 ease-out-soft *:pointer-events-auto",
            bar.isHidden && "translate-y-16",
          )}
        >
          <BookmarkButton unit={unit} page={page} spot={spot} isFloating />
          <FloatingButton
            ref={toggleRef}
            label={`Open ${unit} controls`}
            aria-expanded={false}
            onClick={bar.openAndFocus}
          >
            <Ellipsis />
          </FloatingButton>
        </div>
      )}
    </div>
  );
}
