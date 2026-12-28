import { useEffect, useRef, useState } from "react";

import { readNotesPlace, saveNotesPlace } from "../utils/notes-place";
import type { Place } from "../utils/outline";

export type ReadingPosition = { noteId: string; offset: number };

export type LastMove = { noteId: string; previousPlace: Place };

export type NotesNavigation = ReturnType<typeof useNotesNavigation>;

export function useNotesNavigation(courseId: string) {
  const [savedPlace] = useState(() => readNotesPlace(courseId));
  const [selectedId, setSelectedId] = useState(savedPlace?.noteId ?? null);
  const [isReading, setIsReading] = useState(savedPlace?.isReading ?? false);
  const [jump, setJump] = useState<{ noteId: string } | null>(savedPlace);
  const [lastMove, setLastMove] = useState<LastMove | null>(null);
  const readingPositionRef = useRef<ReadingPosition | null>(savedPlace && { noteId: savedPlace.noteId, offset: 0 });
  const outlineTopRef = useRef(0);

  useEffect(() => {
    if (selectedId) {
      saveNotesPlace(courseId, { noteId: selectedId, isReading });
    }
  }, [courseId, selectedId, isReading]);

  function open(noteId: string) {
    readingPositionRef.current = { noteId, offset: 0 };
    setSelectedId(noteId);
    setIsReading(true);
    setJump({ noteId });
  }

  return {
    selectedId,
    isReading,
    jump,
    lastMove,
    readingPositionRef,
    outlineTopRef,
    open,
    follow: setSelectedId,
    setLastMove,
    showOutline: () => setIsReading(false),
    showReading: () => setIsReading(true),
  };
}
