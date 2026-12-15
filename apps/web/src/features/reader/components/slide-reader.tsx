"use client";

import { NotebookText } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button, IconButton } from "@/components/ui/button";
import type { ReaderPassage } from "@/types/api";

import { useShowNotes } from "../hooks/use-show-notes";
import { type SlideDeck, useSlideDeck } from "../hooks/use-slide-deck";
import { READER_EXCERPT_LENGTH } from "../utils/reader-excerpt";
import type { ApplyReaderJump } from "../utils/reader-jump";
import { isSlideInRange, slideExcerpt } from "../utils/slide-pages";
import { ReaderControls } from "./reader-controls";
import { SlideSearch } from "./slide-search";

export function SlideReader({
  bytes, initialSlide, onSlideChange, onRetry, onCapture, onContextChange, jump, applyJump,
}: {
  bytes: Uint8Array<ArrayBuffer>;
  initialSlide: number;
  onSlideChange: (slide: number) => void;
  onRetry: () => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  jump: { slide: number } | null;
  applyJump: ApplyReaderJump;
}) {
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [showNotes, setShowNotes] = useShowNotes();
  const [slide, setSlide] = useState(1);
  const slideRef = useRef(1);
  const isRestored = useRef(false);
  const [zoom, setZoom] = useState(100);
  const [controlsHeight, setControlsHeight] = useState(0);

  const followScroll = useCallback((number: number) => {
    const isNewSlide = isRestored.current && number !== slideRef.current;
    if (!isNewSlide) return;
    slideRef.current = number;
    setSlide(number);
    onSlideChange(number);
  }, [onSlideChange]);

  const readSlide = useCallback(() => slideRef.current, []);
  const { deck, failed } = useSlideDeck({
    bytes,
    stage,
    viewport,
    showNotes,
    onSlideChange: followScroll,
    currentSlide: readSlide,
  });

  const goToSlide = useCallback((number: number, save = true) => {
    slideRef.current = number;
    setSlide(number);
    if (save) onSlideChange(number);
    void deck?.viewer.goToSlide(number - 1, { behavior: "instant", block: "start" });
  }, [deck, onSlideChange]);

  useEffect(() => {
    if (!deck || isRestored.current) return;
    goToSlide(Math.min(Math.max(initialSlide, 1), deck.slideCount), false);
    isRestored.current = true;
  }, [deck, goToSlide, initialSlide]);

  useEffect(() => {
    if (!deck) return;
    onContextChange(currentPassage(deck, slide));
  }, [deck, slide, onContextChange]);

  useEffect(() => {
    if (!deck || !jump) return;
    applyJump(jump, () => {
      if (!isSlideInRange(jump.slide, deck.slideCount)) return null;
      const origin = slideRef.current;
      goToSlide(jump.slide, false);
      viewport.current?.focus({ preventScroll: true });
      viewport.current?.scrollIntoView({ block: "nearest" });
      return { slide: origin };
    });
  }, [applyJump, deck, goToSlide, jump]);

  useEffect(() => {
    const isNewZoom = deck !== null && deck.viewer.zoomPercent !== zoom;
    if (isNewZoom) void deck.viewer.setZoom(zoom);
  }, [deck, zoom]);

  if (failed) {
    return (
      <div role="alert" className="m-6 space-y-3">
        <p className="text-danger">Couldn’t render these slides.</p>
        <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
      </div>
    );
  }

  return (
    <div ref={root} className="relative isolate flex min-h-0 flex-1 flex-col">
      <div
        ref={viewport} tabIndex={0} role="region" aria-label="Slides" data-reader-scroll
        className="min-h-24 flex-1 overflow-auto px-3 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-fg-muted sm:px-6"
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
            <IconButton label="Notes" size="sm" aria-pressed={showNotes} onClick={() => setShowNotes(!showNotes)}>
              <NotebookText />
            </IconButton>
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
