import { type RefObject, useEffect, useState } from "react";

const SEEN_FROM_START = 8;

type SeenSectionsOptions = {
  area: RefObject<HTMLElement | null>;
  noteIds: string[];
  startId: string | null;
};

export function useSeenSections({ area, noteIds, startId }: SeenSectionsOptions) {
  const [shownStartId, setShownStartId] = useState(startId);
  const [seenIds, setSeenIds] = useState<ReadonlySet<string>>(() => new Set(findAround(noteIds, startId)));
  const listKey = noteIds.join();

  if (startId !== shownStartId) {
    setShownStartId(startId);
    setSeenIds(addIds(seenIds, findAround(noteIds, startId)));
  }

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const newIds = entries.filter((entry) => entry.isIntersecting).map((entry) => readNoteId(entry.target));
        setSeenIds((current) => addIds(current, newIds));
      },
      { root: area.current, rootMargin: "100% 0px" },
    );
    area.current?.querySelectorAll("[data-note-id]").forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [area, listKey]);

  return seenIds;
}

function findAround(noteIds: string[], startId: string | null) {
  const start = Math.max(0, noteIds.indexOf(startId ?? ""));
  return noteIds.slice(Math.max(0, start - SEEN_FROM_START), start + SEEN_FROM_START + 1);
}

function addIds(current: ReadonlySet<string>, ids: string[]) {
  if (ids.every((id) => current.has(id))) {
    return current;
  }
  return new Set([...current, ...ids]);
}

function readNoteId(section: Element) {
  return (section as HTMLElement).dataset.noteId ?? "";
}
