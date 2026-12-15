"use client";

import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import type { ReaderPassage } from "@/types/api";

import { useReaderKeys } from "../hooks/use-reader-keys";
import { ReaderToolbar } from "./reader-toolbar";
import { SelectionControl } from "./selection-control";

const ZOOM_STEP = 25;
const MIN_ZOOM = 50;
const MAX_ZOOM = 200;

const floatingPanel = "pointer-events-auto max-w-full rounded-floating border border-line-strong bg-surface-elevated shadow-floating";

type ReaderControlsProps = {
  unit: "page" | "slide";
  page: number;
  numPages: number;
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
      <ReaderToolbar
        className={floatingPanel}
        unit={unit}
        page={page}
        numPages={numPages}
        goToPage={goToPage}
        zoom={zoom}
        setZoom={setZoom}
        searchOpen={isSearchOpen}
        toggleSearch={() => setIsSearchOpen(!isSearchOpen)}
        searchToggle={searchToggle}
      >
        {toolbarExtra}
      </ReaderToolbar>
    </div>
  );
}
