"use client";

import { Undo2 } from "lucide-react";
import { type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { DocumentLocation, DocumentMetadata, ReaderPassage, ReadingPosition } from "@/types/api";
import { locationKindFor } from "@/utils/locations";

import { downloadDocument } from "../api/download-document";
import { useReadingPosition } from "../hooks/use-reading-position";
import {
  type ApplyReaderJump,
  type ReaderJump,
  type ReaderTarget,
  startingJump,
  toReaderTarget,
} from "../utils/reader-jump";
import { type LoadedDocument, ReaderView } from "./reader-view";

type ReaderState = { kind: "loading" } | LoadedDocument | { kind: "error" };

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
  const [jump, setJump] = useState<ReaderJump | null>(() => startingJump(initialLocation, file_type));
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
        } else if (file_type === "slides") {
          setState({ kind: "slides", bytes });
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
      <ReaderView
        loaded={state}
        readingPosition={reading_position}
        rememberPosition={rememberPosition}
        onRetry={retry}
        onCapture={onCapture}
        onContextChange={onContextChange}
        target={jump?.target ?? null}
        applyJump={applyJump}
      />
    </>
  );
}
