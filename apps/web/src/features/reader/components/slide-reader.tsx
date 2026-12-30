"use client";

import type { PptxViewer } from "@aiden0z/pptx-renderer";
import { NotebookText } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { LoadError } from "@/components/ui/load-error";
import type { ReaderPassage } from "@/types/api";

import { useShowNotes } from "../hooks/use-show-notes";
import { type SlideDeck, useSlideDeck } from "../hooks/use-slide-deck";
import { measureOffset, type PageSpot, scrollToOffset } from "../utils/page-spot";
import { READER_EXCERPT_LENGTH } from "../utils/reader-excerpt";
import type { ApplyReaderJump } from "../utils/reader-jump";
import { findSlide, isSlideInRange, slideExcerpt } from "../utils/slide-pages";
import { BelowHeader } from "./below-header";
import { DockButton } from "./dock-button";
import { ReaderControls } from "./reader-controls";
import { SlideSearch } from "./slide-search";

export function SlideReader({
  bytes, onRetry, onCapture, onContextChange, onPageChange, jump, applyJump,
}: {
  bytes: Uint8Array<ArrayBuffer>;
  onRetry: () => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  onPageChange?: (page: number, pageCount: number | null) => void;
  jump: { slide: number; offset?: number } | null;
  applyJump: ApplyReaderJump;
}) {
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [showNotes, setShowNotes] = useShowNotes();
  const [slide, setSlide] = useState(1);
  const slideRef = useRef(1);
  const spot = useRef<PageSpot>({ page: 1, offset: 0 });
  const [zoom, setZoom] = useState(100);
  const [controlsHeight, setControlsHeight] = useState(0);

  const trackSpot = useCallback(() => {
    const holder = viewport.current && findSlide(viewport.current, slideRef.current);
    if (viewport.current && holder) {
      spot.current = { page: slideRef.current, offset: measureOffset(viewport.current, holder) };
    }
  }, []);

  const followScroll = useCallback((number: number) => {
    slideRef.current = number;
    setSlide(number);
    trackSpot();
  }, [trackSpot]);

  const showSpot = useCallback(async (viewer: PptxViewer, target: PageSpot) => {
    slideRef.current = target.page;
    setSlide(target.page);
    await viewer.goToSlide(target.page - 1, { behavior: "instant", block: "start" });
    const holder = viewport.current && findSlide(viewport.current, target.page);
    if (viewport.current && holder) scrollToOffset(viewport.current, holder, target.offset);
    spot.current = target;
  }, []);

  const returnToSpot = useCallback((viewer: PptxViewer) => void showSpot(viewer, spot.current), [showSpot]);
  const { deck, failed } = useSlideDeck({
    bytes,
    stage,
    viewport,
    showNotes,
    onSlideChange: followScroll,
    onRendered: returnToSpot,
  });

  const goToSlide = useCallback((number: number, offset = 0) => {
    if (deck) void showSpot(deck.viewer, { page: number, offset });
  }, [deck, showSpot]);

  function followViewportScroll() {
    if (deck && !deck.viewer.isRendering) trackSpot();
  }

  useEffect(() => {
    if (!deck) return;
    onContextChange(currentPassage(deck, slide));
  }, [deck, slide, onContextChange]);

  useEffect(() => {
    onPageChange?.(slide, deck?.slideCount ?? null);
  }, [onPageChange, slide, deck]);

  useEffect(() => {
    if (!deck || !jump) return;
    applyJump(jump, () => {
      if (!isSlideInRange(jump.slide, deck.slideCount)) return false;
      goToSlide(jump.slide, jump.offset);
      viewport.current?.focus({ preventScroll: true });
      viewport.current?.scrollIntoView({ block: "nearest" });
      return true;
    });
  }, [applyJump, deck, goToSlide, jump]);

  useEffect(() => {
    const isNewZoom = deck !== null && deck.viewer.zoomPercent !== zoom;
    if (isNewZoom) void deck.viewer.setZoom(zoom);
  }, [deck, zoom]);

  if (failed) {
    return (
      <BelowHeader>
        <LoadError message="Couldn’t render these slides." onRetry={onRetry} className="m-5" />
      </BelowHeader>
    );
  }

  return (
    <div ref={root} className="relative isolate flex min-h-0 flex-1 flex-col">
      <div
        ref={viewport} tabIndex={0} role="region" aria-label="Slides" data-reader-scroll onScroll={followViewportScroll}
        className="min-h-24 flex-1 quiet-scrollbar scroll-pt-(--header-height,0px) overflow-auto px-3 pt-(--header-height,0px) focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-fg-muted sm:px-6"
      >
        {!deck && <p role="status" className="py-6 text-center text-fg-muted">Loading slides…</p>}
        <div ref={stage} className="mx-auto w-full max-w-[700px] py-6" />
        <div aria-hidden="true" style={{ height: controlsHeight }} />
      </div>
      {deck && (
        <ReaderControls
          unit="slide"
          page={slide}
          numPages={deck.slideCount}
          spot={spot}
          goToPage={goToSlide}
          zoom={zoom}
          setZoom={setZoom}
          content={stage}
          keyTarget={root}
          onCapture={onCapture}
          onHeightChange={setControlsHeight}
          renderSearch={(inputRef) => (
            <SlideSearch deck={deck} slide={slide} goToSlide={goToSlide} stage={stage} inputRef={inputRef} />
          )}
          toolbarExtra={
            <DockButton label="Speaker notes" className="aria-pressed:bg-active" aria-pressed={showNotes} onClick={() => setShowNotes(!showNotes)}>
              <NotebookText />
            </DockButton>
          }
        />
      )}
    </div>
  );
}

function currentPassage(deck: SlideDeck, slide: number): ReaderPassage | null {
  const texts = deck.texts[slide - 1] ?? [];
  const notes = deck.notes[slide - 1] ?? "";
  const text = slideExcerpt(texts, notes, READER_EXCERPT_LENGTH);
  if (!text) {
    return null;
  }
  return { kind: "slide", slide, text };
}
