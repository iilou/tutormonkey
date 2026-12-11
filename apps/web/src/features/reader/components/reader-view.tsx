"use client";

import dynamic from "next/dynamic";

import type { ReaderPassage, ReadingPosition } from "@/types/api";

import type { ApplyReaderJump, ReaderTarget } from "../utils/reader-jump";
import { TextReader } from "./text-reader";

const PdfReader = dynamic(() => import("./pdf-reader").then((module) => module.PdfReader), {
  ssr: false,
  loading: () => (
    <p role="status" className="m-6 text-fg-muted">
      Loading PDF reader…
    </p>
  ),
});

const SlideReader = dynamic(() => import("./slide-reader").then((module) => module.SlideReader), {
  ssr: false,
  loading: () => (
    <p role="status" className="m-6 text-fg-muted">
      Loading slide reader…
    </p>
  ),
});

export type LoadedDocument =
  | { kind: "pdf"; bytes: Uint8Array<ArrayBuffer> }
  | { kind: "slides"; bytes: Uint8Array<ArrayBuffer> }
  | { kind: "text"; text: string };

type ReaderViewProps = {
  loaded: LoadedDocument;
  readingPosition: ReadingPosition | null;
  rememberPosition: (position: ReadingPosition) => void;
  onRetry: () => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  target: ReaderTarget | null;
  applyJump: ApplyReaderJump;
};

export function ReaderView({
  loaded, readingPosition, rememberPosition, onRetry, onCapture, onContextChange, target, applyJump,
}: ReaderViewProps) {
  if (loaded.kind === "pdf") {
    return (
      <PdfReader
        bytes={loaded.bytes}
        initialPage={readingPosition && "page" in readingPosition ? readingPosition.page : 1}
        onPageChange={(page) => rememberPosition({ page })}
        onRetry={onRetry}
        onCapture={onCapture}
        onContextChange={onContextChange}
        jump={target && "page" in target ? target : null}
        applyJump={applyJump}
      />
    );
  }

  if (loaded.kind === "slides") {
    return (
      <SlideReader
        bytes={loaded.bytes}
        initialSlide={readingPosition && "slide" in readingPosition ? readingPosition.slide : 1}
        onSlideChange={(slide) => rememberPosition({ slide })}
        onRetry={onRetry}
        onCapture={onCapture}
        onContextChange={onContextChange}
        jump={target && "slide" in target ? target : null}
        applyJump={applyJump}
      />
    );
  }

  return (
    <TextReader
      text={loaded.text}
      initialOffset={readingPosition && "offset" in readingPosition ? readingPosition.offset : 0}
      onOffsetChange={(offset) => rememberPosition({ offset })}
      onCapture={onCapture}
      onContextChange={onContextChange}
      jump={target && "offset" in target ? target : null}
      applyJump={applyJump}
    />
  );
}
