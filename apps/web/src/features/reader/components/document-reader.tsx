"use client";

import { Undo2 } from "lucide-react";
import dynamic from "next/dynamic";
import { type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { DocumentLocation, DocumentMetadata, ReaderPassage, ReadingPosition } from "@/types/api";

import { locationKindFor } from "@/utils/locations";

import { downloadDocument } from "../api/download-document";
import { useReadingPosition } from "../hooks/use-reading-position";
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

type ReaderState =
  | { kind: "loading" }
  | { kind: "pdf"; bytes: Uint8Array<ArrayBuffer> }
  | { kind: "text"; text: string }
  | { kind: "error" };

type Jump = { target: ReaderTarget; returning?: true };

export type DocumentReaderHandle = {
  goToLocation: (location: DocumentLocation) => void;
};

type DocumentReaderProps = {
  ref: Ref<DocumentReaderHandle>;
  document: DocumentMetadata;
  initialLocation: DocumentLocation | null;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
};

export function DocumentReader({ ref, document, initialLocation, onCapture, onContextChange }: DocumentReaderProps) {
  const { id, file_type, file_size, reading_position } = document;
  const [state, setState] = useState<ReaderState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [returnTo, setReturnTo] = useState<ReadingPosition | null>(null);
  const [jump, setJump] = useState<Jump | null>(() => startingJump(initialLocation, file_type));
  const [jumpFailed, setJumpFailed] = useState(
    initialLocation !== null && initialLocation.kind !== locationKindFor(file_type),
  );
  const lastAppliedTarget = useRef<ReaderTarget | null>(null);
  const { savePosition, saveFailed } = useReadingPosition(id);

  useImperativeHandle(
    ref,
    () => ({
      goToLocation(location) {
        if (location.kind !== locationKindFor(file_type)) {
          setJumpFailed(true);
          return;
        }
        setJump({ target: toReaderTarget(location) });
      },
    }),
    [file_type],
  );

  const applyJump = useCallback<ApplyReaderJump>(
    (target, move) => {
      if (jump?.target !== target || lastAppliedTarget.current === target) {
        return;
      }
      lastAppliedTarget.current = target;
      const previousPosition = move();
      setJumpFailed(!previousPosition);
      setJump((pending) => (pending === jump ? null : pending));
      if (jump.returning) {
        setReturnTo(null);
      } else if (previousPosition) {
        setReturnTo((existing) => existing ?? previousPosition);
      }
    },
    [jump],
  );

  useEffect(() => {
    const controller = new AbortController();
    downloadDocument(id, file_size, controller.signal).then(
      (bytes) => {
        if (controller.signal.aborted) {
          return;
        }
        if (file_type === "pdf") {
          setState({ kind: "pdf", bytes });
        } else {
          setState({ kind: "text", text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) });
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setState({ kind: "error" });
        }
      },
    );
    return () => controller.abort();
  }, [id, file_type, file_size, attempt]);

  function retry() {
    onContextChange(null);
    setReturnTo(null);
    setJumpFailed(false);
    setState({ kind: "loading" });
    setAttempt((current) => current + 1);
  }

  function rememberPosition(position: ReadingPosition) {
    if (!returnTo) {
      savePosition(position);
    }
  }

  if (state.kind === "loading") {
    return (
      <p role="status" className="m-6 text-fg-muted">
        Loading document…
      </p>
    );
  }

  if (state.kind === "error") {
    return (
      <Alert variant="destructive" className="m-5">
        <AlertDescription>Couldn’t open the file.</AlertDescription>
        <Button variant="secondary" size="sm" className="mt-2" onClick={retry}>
          Try again
        </Button>
      </Alert>
    );
  }

  return (
    <>
      {returnTo && (
        <div className="shrink-0 border-b border-line px-4 py-2">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2"
            disabled={jump?.returning}
            onClick={() => setJump({ target: returnTo, returning: true })}
          >
            <Undo2 />
            Return to reading position
          </Button>
        </div>
      )}
      {jumpFailed && (
        <Alert variant="destructive" className="m-3 shrink-0">
          <AlertDescription>This source location is unavailable.</AlertDescription>
        </Alert>
      )}
      {saveFailed && (
        <Alert variant="destructive" className="m-3 shrink-0">
          <AlertDescription>Couldn’t save your reading position.</AlertDescription>
        </Alert>
      )}
      {state.kind === "pdf" ? (
        <PdfReader
          bytes={state.bytes}
          initialPage={reading_position && "page" in reading_position ? reading_position.page : 1}
          onPageChange={(page) => rememberPosition({ page })}
          onRetry={retry}
          onCapture={onCapture}
          onContextChange={onContextChange}
          jump={jump && "page" in jump.target ? jump.target : null}
          applyJump={applyJump}
        />
      ) : (
        <TextReader
          text={state.text}
          initialOffset={reading_position && "offset" in reading_position ? reading_position.offset : 0}
          onOffsetChange={(offset) => rememberPosition({ offset })}
          onCapture={onCapture}
          onContextChange={onContextChange}
          jump={jump && "offset" in jump.target ? jump.target : null}
          applyJump={applyJump}
        />
      )}
    </>
  );
}

function toReaderTarget(location: DocumentLocation): ReaderTarget {
  if (location.kind === "pdf") {
    return { page: location.page };
  }
  if (location.kind === "slide") {
    return { slide: location.slide };
  }
  return { offset: location.start, end: location.end };
}

function startingJump(location: DocumentLocation | null, fileType: DocumentMetadata["file_type"]): Jump | null {
  if (location && location.kind === locationKindFor(fileType)) {
    return { target: toReaderTarget(location) };
  }
  return null;
}
