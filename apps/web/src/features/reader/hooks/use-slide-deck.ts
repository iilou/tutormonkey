"use client";

import { buildTextIndex, PptxViewer, RECOMMENDED_ZIP_LIMITS } from "@aiden0z/pptx-renderer";
import { type RefObject, useEffect, useRef, useState } from "react";

import { SLIDE_FONT_FACES, SLIDE_PDFJS } from "../utils/slide-assets";
import { readSlideNotes } from "../utils/slide-notes";
import { attachNotes, showAllNotes } from "../utils/slide-pages";

export type SlideDeck = {
  viewer: PptxViewer;
  slideCount: number;
  notes: string[];
  texts: string[][];
};

type SlideDeckOptions = {
  bytes: Uint8Array<ArrayBuffer>;
  stage: RefObject<HTMLDivElement | null>;
  viewport: RefObject<HTMLDivElement | null>;
  showNotes: boolean;
  onSlideChange: (slide: number) => void;
  currentSlide: () => number;
};

export function useSlideDeck({ bytes, stage, viewport, showNotes, onSlideChange, currentSlide }: SlideDeckOptions) {
  const [deck, setDeck] = useState<SlideDeck | null>(null);
  const [failed, setFailed] = useState(false);
  const notes = useRef<string[]>([]);
  const isShown = useRef(showNotes);
  const followSlide = useRef(onSlideChange);
  const readCurrentSlide = useRef(currentSlide);

  useEffect(() => {
    followSlide.current = onSlideChange;
    readCurrentSlide.current = currentSlide;
  }, [onSlideChange, currentSlide]);

  useEffect(() => {
    isShown.current = showNotes;
    if (stage.current) {
      showAllNotes(stage.current, showNotes);
    }
  }, [showNotes, stage]);

  useEffect(() => {
    const container = stage.current;
    if (!container) {
      return;
    }
    const controller = new AbortController();
    let isOpen = false;
    const viewer: PptxViewer = new PptxViewer(container, {
      zipLimits: RECOMMENDED_ZIP_LIMITS,
      fontFaces: SLIDE_FONT_FACES,
      pdfjs: SLIDE_PDFJS,
      scrollContainer: viewport.current ?? undefined,
      fitMode: "contain",
      onSlideChange: (index) => {
        if (!viewer.isRendering) followSlide.current(index + 1);
      },
      onSlideRendered: (index, element) => attachToItem(element, notes.current[index], isShown.current),
      onRenderComplete: () => {
        attachEverywhere(container, notes.current, isShown.current);
        if (isOpen) void viewer.goToSlide(readCurrentSlide.current() - 1, { behavior: "instant", block: "start" });
      },
    });

    openDeck(viewer, bytes, controller.signal).then(
      (opened) => {
        if (controller.signal.aborted) {
          return;
        }
        isOpen = true;
        notes.current = opened.notes;
        attachEverywhere(container, opened.notes, isShown.current);
        setDeck(opened);
      },
      () => {
        if (!controller.signal.aborted) {
          setFailed(true);
        }
      },
    );

    return () => {
      controller.abort();
      viewer.destroy();
    };
  }, [bytes, stage, viewport]);

  return { deck, failed };
}

async function openDeck(viewer: PptxViewer, bytes: Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<SlideDeck> {
  await viewer.open(bytes, { listOptions: { windowed: true }, signal });
  const presentation = viewer.presentationData;
  if (!presentation) {
    throw new Error("The presentation couldn't be read.");
  }
  const notes = await readSlideNotes(bytes, presentation.slides);
  const texts = presentation.slides.map((): string[] => []);
  for (const entry of buildTextIndex(presentation)) {
    texts[entry.slideIndex]?.push(entry.text);
  }
  return { viewer, slideCount: viewer.slideCount, notes, texts };
}

function attachToItem(element: HTMLElement, notes: string | undefined, isShown: boolean) {
  const item = element.closest<HTMLElement>("[data-slide-index]");
  if (item) {
    attachNotes(item, notes ?? "", isShown);
  }
}

function attachEverywhere(container: HTMLElement, notes: string[], isShown: boolean) {
  for (const item of container.querySelectorAll<HTMLElement>("[data-slide-index]")) {
    attachNotes(item, notes[Number(item.dataset.slideIndex)] ?? "", isShown);
  }
}
