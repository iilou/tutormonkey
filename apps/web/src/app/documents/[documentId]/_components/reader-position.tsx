"use client";

import { createContext, type ReactNode, use, useMemo, useState } from "react";

import type { ReaderPassage } from "@/types/api";

import { useCurrentPage } from "./use-current-page";

type ReaderPosition = { page: number; pageCount: number | null; passage: ReaderPassage | null };

type TrackReaderPosition = {
  setPage: (page: number, pageCount: number | null) => void;
  setPassage: (passage: ReaderPassage | null) => void;
};

const PositionContext = createContext<ReaderPosition | null>(null);
const TrackPositionContext = createContext<TrackReaderPosition | null>(null);

export function ReaderPositionProvider({ documentId, children }: { documentId: string; children: ReactNode }) {
  const { currentPage: page, pageCount, setCurrentPage: setPage } = useCurrentPage(documentId);
  const [passage, setPassage] = useState<ReaderPassage | null>(null);
  const position = useMemo(() => ({ page, pageCount, passage }), [page, pageCount, passage]);
  const track = useMemo(() => ({ setPage, setPassage }), [setPage]);

  return (
    <TrackPositionContext value={track}>
      <PositionContext value={position}>{children}</PositionContext>
    </TrackPositionContext>
  );
}

export function AtReaderPosition({ children }: { children: (position: ReaderPosition) => ReactNode }) {
  const position = use(PositionContext);
  if (!position) {
    throw new Error("AtReaderPosition needs a ReaderPositionProvider.");
  }
  return children(position);
}

export function useTrackReaderPosition() {
  const track = use(TrackPositionContext);
  if (!track) {
    throw new Error("useTrackReaderPosition needs a ReaderPositionProvider.");
  }
  return track;
}
