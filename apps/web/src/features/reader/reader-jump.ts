import type { ReadingPosition } from "@/lib/document-location";

export type ReaderTarget = { page: number } | { offset: number; end?: number };

export type ApplyReaderJump = (target: ReaderTarget, move: () => ReadingPosition | null) => void;
