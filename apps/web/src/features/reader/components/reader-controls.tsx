"use client";

import { Ellipsis, X } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import type { ReaderPassage } from "@/types/api";
import { cn } from "@/utils/cn";

import { useReaderKeys } from "../hooks/use-reader-keys";
import type { PageSpot } from "../utils/page-spot";
import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../utils/zoom";
import { BookmarkButton } from "./bookmark-button";
import { DockButton } from "./dock-button";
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
  const [isOpen, setIsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const dockToggle = useRef<HTMLButtonElement>(null);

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
    close: closeTopmost,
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
    setIsOpen(true);
    if (isSearchOpen) {
      searchInput.current?.focus();
      return;
    }
    setIsSearchOpen(true);
  }

  function toggleDock() {
    if (isOpen) {
      setIsSearchOpen(false);
    }
    setIsOpen(!isOpen);
  }

  function closeTopmost() {
    if (isSearchOpen) {
      setIsSearchOpen(false);
      moveFocusFromControls(searchToggle);
      return true;
    }
    if (isOpen) {
      setIsOpen(false);
      moveFocusFromControls(dockToggle);
      return true;
    }
    return false;
  }

  function moveFocusFromControls(target: RefObject<HTMLElement | null>) {
    if (controls.current?.contains(document.activeElement)) {
      target.current?.focus({ preventScroll: true });
    }
  }

  let captureMode: "pdf" | "slides" = "pdf";
  let searchPanelId = "reader-pdf-search";
  if (unit === "slide") {
    captureMode = "slides";
    searchPanelId = "reader-slide-search";
  }
  let toggleLabel = `Open ${unit} controls`;
  if (isOpen) {
    toggleLabel = `Close ${unit} controls`;
  }

  return (
    <div
      ref={controls}
      className="@container pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-end gap-2 px-2 pt-1.5 pb-3 sm:px-4 sm:pb-4"
    >
      <div className="max-w-full self-center">
        <SelectionControl content={content} mode={captureMode} onCapture={onCapture} />
      </div>
      <div
        id={searchPanelId}
        hidden={!isSearchOpen}
        className="pointer-events-auto max-w-full animate-soften-in"
      >
        {renderSearch(searchInput)}
      </div>
      <div className="dock-surface pointer-events-auto flex max-w-full items-center rounded-full p-1">
        <ReaderToolbar
          isOpen={isOpen}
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
        <BookmarkButton unit={unit} page={page} spot={spot} />
        <DockButton ref={dockToggle} label={toggleLabel} aria-expanded={isOpen} onClick={toggleDock}>
          <span className="grid *:transition-[opacity,rotate,scale,filter] *:duration-300 *:ease-out-soft *:[grid-area:1/1]">
            <Ellipsis className={cn(isOpen && "scale-50 rotate-90 opacity-0 blur-[3px]")} />
            <X className={cn(!isOpen && "scale-50 -rotate-90 opacity-0 blur-[3px]")} />
          </span>
        </DockButton>
      </div>
    </div>
  );
}
