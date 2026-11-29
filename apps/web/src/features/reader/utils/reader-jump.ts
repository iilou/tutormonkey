import type { ReadingPosition } from "@/types/api";

export type ReaderTarget = { page: number } | { offset: number; end?: number };

export type ApplyReaderJump = (target: ReaderTarget, move: () => ReadingPosition | null) => void;
