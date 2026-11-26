"use client";

import dynamic from "next/dynamic";
import { type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import type { DocumentMetadata } from "@/features/library/types";
import { downloadDocument } from "@/features/reader/download";
import type { ApplyReaderJump, ReaderTarget } from "@/features/reader/reader-jump";
import { TextReader } from "@/features/reader/text-reader";
import { useReadingPosition } from "@/features/reader/use-reading-position";
import { ApiError } from "@/lib/api/http";
import type { DocumentLocation, DocumentPassage, ReadingPosition } from "@/lib/document-location";

const PdfReader = dynamic(() => import("./pdf-reader").then((module) => module.PdfReader), {
  ssr: false,
  loading: () => <p role="status" className="m-5 text-sm text-muted-foreground">Loading PDF reader…</p>,
});

type ReaderState =
  | { kind: "loading" }
  | { kind: "pdf"; bytes: Uint8Array<ArrayBuffer> }
  | { kind: "text"; text: string }
  | { kind: "error"; message: string };

export type DocumentReaderHandle = {
  navigateToSource: (source: DocumentLocation) => void;
  rememberPosition: () => void;
};

function readerTarget(source: DocumentLocation): ReaderTarget {
  return source.kind === "pdf" ? { page: source.page } : { offset: source.start, end: source.end };
}

export function DocumentReader({ ref, document, source, onCapture, onContextChange }: {
  ref: Ref<DocumentReaderHandle>;
  document: DocumentMetadata;
  source: DocumentLocation | null;
  onCapture: (passage: DocumentPassage) => string | undefined;
  onContextChange: (passage: DocumentPassage | null) => void;
}) {
  const [state, setState] = useState<ReaderState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [returnTo, setReturnTo] = useState<ReadingPosition | null>(null);
  const [jump, setJump] = useState<{ target: ReaderTarget; returning?: true } | null>(
    () => source?.kind === document.file_type ? { target: readerTarget(source) } : null,
  );
  const [jumpFailed, setJumpFailed] = useState(source !== null && source.kind !== document.file_type);
  const lastApplied = useRef<ReaderTarget | null>(null);
  const { id, file_type, file_size } = document;
  const { position, queue, flush, saveFailed, rememberPosition } = useReadingPosition(document);

  useImperativeHandle(ref, () => ({
    rememberPosition,
    navigateToSource(source) {
      if (source.kind !== file_type) {
        setJumpFailed(true);
        return;
      }
      setJump({ target: readerTarget(source) });
    },
  }), [file_type, rememberPosition]);

  const applyJump = useCallback<ApplyReaderJump>((target, move) => {
    if (jump?.target !== target || lastApplied.current === target) return;
    lastApplied.current = target;
    const origin = move();
    setJumpFailed(!origin);
    setJump((pending) => pending === jump ? null : pending);
    if (jump.returning) setReturnTo(null);
    else if (origin) setReturnTo((previous) => previous ?? origin);
  }, [jump]);

  function retry() {
    onContextChange(null);
    setReturnTo(null);
    setJump((pending) => pending?.returning ? null : pending);
    setJumpFailed(false);
    setState({ kind: "loading" });
    setAttempt((current) => current + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const bytes = await downloadDocument(id, file_size, controller.signal);
        if (!controller.signal.aborted) {
          setState(file_type === "pdf"
            ? { kind: "pdf", bytes }
            : { kind: "text", text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const unavailable = error instanceof ApiError && [401, 404, 409].includes(error.status);
          setState({
            kind: "error",
            message: unavailable ? "This document is unavailable." : "Couldn’t open the file.",
          });
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [id, file_type, file_size, attempt]);

  if (state.kind === "loading") {
    return <p role="status" className="m-5 text-sm text-muted-foreground">Loading document…</p>;
  }
  if (state.kind === "error") {
    return (
      <Alert variant="destructive" className="m-5">
        <AlertDescription>{state.message}</AlertDescription>
        <button type="button" className="button button-secondary mt-2" onClick={retry}>
          Try again
        </button>
      </Alert>
    );
  }
  return (
    <>
      {returnTo && (
        <div className="shrink-0 border-b bg-background px-3 py-1">
          <button
            type="button"
            className="button button-secondary"
            disabled={jump?.returning}
            onClick={() => setJump({ target: returnTo, returning: true })}
          >
            Return to reading position
          </button>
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
          <button type="button" className="button button-secondary mt-2" onClick={() => void flush()}>
            Retry save
          </button>
        </Alert>
      )}
      {state.kind === "pdf" ? (
        <PdfReader
          bytes={state.bytes}
          initialPage={position && "page" in position ? position.page : 1}
          onPageChange={(page) => { if (!returnTo) queue({ page }); }}
          onRetry={retry}
          onCapture={onCapture}
          onContextChange={onContextChange}
          jump={jump && "page" in jump.target ? jump.target : null}
          applyJump={applyJump}
        />
      ) : (
        <TextReader
          text={state.text}
          initialOffset={position && "offset" in position ? position.offset : 0}
          onOffsetChange={(offset) => { if (!returnTo) queue({ offset }); }}
          onCapture={onCapture}
          onContextChange={onContextChange}
          jump={jump && "offset" in jump.target ? jump.target : null}
          applyJump={applyJump}
        />
      )}
    </>
  );
}
