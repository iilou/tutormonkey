"use client";

import dynamic from "next/dynamic";

import type { ReaderPassage } from "@/types/api";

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
  if (loaded.kind === "pdf") {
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
  }

  if (loaded.kind === "slides") {
    return (
      <SlideReader
        bytes={loaded.bytes}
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
      onCapture={onCapture}
      onContextChange={onContextChange}
      jump={target && "offset" in target ? target : null}
      applyJump={applyJump}
    />
  );
}
