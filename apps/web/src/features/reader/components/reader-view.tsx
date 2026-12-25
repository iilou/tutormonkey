"use client";

import dynamic from "next/dynamic";

import type { FileType, ReaderPassage } from "@/types/api";
import { assertNever } from "@/utils/assert-never";

import type { ApplyReaderJump, ReaderTarget } from "../utils/reader-jump";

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
  | { kind: "slides"; bytes: Uint8Array<ArrayBuffer> };

export function toLoadedDocument(fileType: FileType, bytes: Uint8Array<ArrayBuffer>): LoadedDocument {
  switch (fileType) {
    case "pdf":
      return { kind: "pdf", bytes };
    case "slides":
      return { kind: "slides", bytes };
    default:
      return assertNever(fileType);
  }
}

type ReaderViewProps = {
  loaded: LoadedDocument;
  onRetry: () => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  onPageChange?: (page: number) => void;
  target: ReaderTarget | null;
  applyJump: ApplyReaderJump;
};

export function ReaderView({
  loaded, onRetry, onCapture, onContextChange, onPageChange, target, applyJump,
}: ReaderViewProps) {
  switch (loaded.kind) {
    case "pdf":
      return (
        <PdfReader
          bytes={loaded.bytes}
          onRetry={onRetry}
          onCapture={onCapture}
          onContextChange={onContextChange}
          onPageChange={onPageChange}
          jump={target && "page" in target ? target : null}
          applyJump={applyJump}
        />
      );
    case "slides":
      return (
        <SlideReader
          bytes={loaded.bytes}
          onRetry={onRetry}
          onCapture={onCapture}
          onContextChange={onContextChange}
          onPageChange={onPageChange}
          jump={target && "slide" in target ? target : null}
          applyJump={applyJump}
        />
      );
    default:
      return assertNever(loaded);
  }
}
