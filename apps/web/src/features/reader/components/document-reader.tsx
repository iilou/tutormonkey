"use client";

import { useQueryClient } from "@tanstack/react-query";
import { memo, type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

import { LoadError } from "@/components/ui/load-error";
import { notifyError } from "@/lib/notifications";
import type { DocumentLocation, DocumentMetadata, ReaderPassage } from "@/types/api";
import { locationKindFor } from "@/utils/locations";

import { downloadDocument } from "../api/download-document";
import { useBookmark } from "../api/get-bookmark";
import { DocumentIdContext } from "../hooks/use-document-id";
import {
  type ApplyReaderJump,
  bookmarkTarget,
  type ReaderTarget,
  startingJump,
  toReaderTarget,
} from "../utils/reader-jump";
import { BelowHeader } from "./below-header";
import { type LoadedDocument, preloadReader, ReaderView, toLoadedDocument } from "./reader-view";

const LOCATION_UNAVAILABLE = "This source location is unavailable.";
const BOOKMARK_UNAVAILABLE = "Couldn’t load your bookmark. Reload the page to try again.";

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
  onPageChange?: (page: number, pageCount: number | null) => void;
};

export const DocumentReader = memo(function DocumentReader({
  ref, document, initialLocation, onCapture, onContextChange, onPageChange,
}: DocumentReaderProps) {
  const { id, file_type, file_size } = document;
  const queryClient = useQueryClient();
  const [state, setState] = useState<ReaderState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [jump, setJump] = useState<ReaderTarget | null>(() => startingJump(initialLocation, file_type));
  const startsAtWrongKind = initialLocation !== null && initialLocation.kind !== locationKindFor(file_type);
  const lastAppliedTarget = useRef<ReaderTarget | null>(null);
  const { data: bookmark, isFetching: isLoadingBookmark, isError: hasBookmarkFailed } = useBookmark(id);
  const [knowsWhereToOpen, setKnowsWhereToOpen] = useState(initialLocation !== null);

  if (!knowsWhereToOpen && !isLoadingBookmark) {
    setKnowsWhereToOpen(true);
    if (bookmark) {
      setJump((requested) => requested ?? bookmarkTarget(bookmark, file_type));
    }
  }

  useEffect(() => {
    if (hasBookmarkFailed) {
      notifyError(BOOKMARK_UNAVAILABLE);
    }
  }, [hasBookmarkFailed]);

  useEffect(() => preloadReader(file_type), [file_type]);

  useEffect(() => {
    if (startsAtWrongKind) {
      notifyError(LOCATION_UNAVAILABLE);
    }
  }, [startsAtWrongKind]);

  useImperativeHandle(
    ref,
    () => ({
      goToLocation(location) {
        if (location.kind !== locationKindFor(file_type)) {
          notifyError(LOCATION_UNAVAILABLE);
          return;
        }
        setJump(toReaderTarget(location));
      },
    }),
    [file_type],
  );

  const applyJump = useCallback<ApplyReaderJump>(
    (target, move) => {
      if (jump !== target || lastAppliedTarget.current === target) {
        return;
      }
      lastAppliedTarget.current = target;
      const hasMoved = move();
      if (!hasMoved) {
        notifyError(LOCATION_UNAVAILABLE);
      }
      setJump((pending) => (pending === jump ? null : pending));
    },
    [jump],
  );

  useEffect(() => {
    const controller = new AbortController();
    downloadDocument({ queryClient, documentId: id, size: file_size, signal: controller.signal }).then(
      (bytes) => {
        if (controller.signal.aborted) {
          return;
        }
        setState(toLoadedDocument(file_type, bytes));
      },
      () => {
        if (!controller.signal.aborted) {
          setState({ kind: "error" });
        }
      },
    );
    return () => controller.abort();
  }, [queryClient, id, file_type, file_size, attempt]);

  function retry() {
    onContextChange(null);
    setState({ kind: "loading" });
    setAttempt((current) => current + 1);
  }

  if (state.kind === "error") {
    return (
      <BelowHeader>
        <LoadError message="Couldn’t open the file." onRetry={retry} className="m-5" />
      </BelowHeader>
    );
  }

  if (state.kind === "loading" || !knowsWhereToOpen) {
    return (
      <BelowHeader>
        <p role="status" className="m-6 text-fg-muted">
          Loading document…
        </p>
      </BelowHeader>
    );
  }

  return (
    <DocumentIdContext value={id}>
      <ReaderView
        loaded={state}
        onRetry={retry}
        onCapture={onCapture}
        onContextChange={onContextChange}
        onPageChange={onPageChange}
        target={jump}
        applyJump={applyJump}
      />
    </DocumentIdContext>
  );
});
