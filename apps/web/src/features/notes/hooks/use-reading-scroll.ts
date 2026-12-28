import { useEffect, useRef } from "react";

import type { NotesNavigation } from "./use-notes-navigation";

const TOP_TOLERANCE = 24;

type ReadingScrollOptions = {
  navigation: NotesNavigation;
  noteIds: string[];
  isPaused: boolean;
};

export function useReadingScroll({ navigation, noteIds, isPaused }: ReadingScrollOptions) {
  const area = useRef<HTMLDivElement>(null);
  const settledTop = useRef<number | null>(null);
  const settledSize = useRef("");
  const { jump, readingPositionRef, follow } = navigation;
  const hasTarget = jump !== null && noteIds.includes(jump.noteId);

  useEffect(() => {
    const element = area.current;
    if (isPaused || !element) {
      return;
    }

    function restorePosition(scroller: HTMLElement) {
      settledSize.current = readSize(scroller);
      const position = readingPositionRef.current;
      const section = findSections(scroller).find(({ dataset }) => dataset.noteId === position?.noteId);
      if (section && position) {
        scroller.scrollTop = section.offsetTop + position.offset;
        settledTop.current = scroller.scrollTop;
      }
    }

    restorePosition(element);
    const observer = new ResizeObserver(() => restorePosition(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [jump, hasTarget, isPaused, readingPositionRef]);

  function trackScroll() {
    const top = area.current?.scrollTop ?? 0;
    const isOwnScroll = settledTop.current !== null && Math.abs(top - settledTop.current) < 1;
    if (!area.current || isOwnScroll || readSize(area.current) !== settledSize.current) {
      return;
    }
    settledTop.current = null;
    const sections = findSections(area.current);
    const current = sections.findLast((section) => section.offsetTop <= top + TOP_TOLERANCE) ?? sections[0];
    const noteId = current?.dataset.noteId;
    if (noteId) {
      readingPositionRef.current = { noteId, offset: top - current.offsetTop };
      follow(noteId);
    }
  }

  return { area, trackScroll };
}

function findSections(area: HTMLElement) {
  return [...area.querySelectorAll<HTMLElement>("[data-note-id]")];
}

function readSize({ clientWidth, clientHeight }: HTMLElement) {
  return `${clientWidth}x${clientHeight}`;
}
