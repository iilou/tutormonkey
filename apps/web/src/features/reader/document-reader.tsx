"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import type { DocumentMetadata } from "@/features/library/types";
import { downloadDocument } from "@/features/reader/download";
import type { ReaderLocation, ReaderPassage } from "@/features/reader/reader-context";
import { TextReader } from "@/features/reader/text-reader";
import { useReadingPosition } from "@/features/reader/use-reading-position";
import { ApiError } from "@/lib/api/http";

const PdfReader = dynamic(() => import("./pdf-reader").then((module) => module.PdfReader), {
  ssr: false,
  loading: () => <p role="status" className="m-5 text-sm text-muted-foreground">Loading PDF reader…</p>,
});

type ReaderState =
  | { kind: "loading" }
  | { kind: "pdf"; bytes: Uint8Array<ArrayBuffer> }
  | { kind: "text"; text: string }
  | { kind: "error"; message: string };

export function DocumentReader({ document, onCapture, onContextChange, sourceJump }: {
  document: DocumentMetadata;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  sourceJump: ReaderLocation | null;
}) {
  const [state, setState] = useState<ReaderState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const { id, file_type, file_size } = document;
  const { position, queue, flush, saveFailed } = useReadingPosition(document);

  function retry() {
    onContextChange(null);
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
          onPageChange={(page) => queue({ page })}
          onRetry={retry}
          onCapture={onCapture}
          onContextChange={onContextChange}
          sourceJump={sourceJump?.kind === "pdf" ? sourceJump : null}
        />
      ) : (
        <TextReader
          text={state.text}
          initialOffset={position && "offset" in position ? position.offset : 0}
          onOffsetChange={(offset) => queue({ offset })}
          onCapture={onCapture}
          onContextChange={onContextChange}
          sourceJump={sourceJump?.kind === "text" ? sourceJump : null}
        />
      )}
    </>
  );
}
