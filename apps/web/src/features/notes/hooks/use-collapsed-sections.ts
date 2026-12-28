import { useState } from "react";

const STORAGE_PREFIX = "tutormonkey:collapsed-notes:";

export function useCollapsedSections(courseId: string) {
  const [collapsedIds, setCollapsedIds] = useState(() => readCollapsed(courseId));

  function save(next: Set<string>) {
    setCollapsedIds(next);
    try {
      localStorage.setItem(STORAGE_PREFIX + courseId, JSON.stringify([...next]));
    } catch {
      return;
    }
  }

  function toggle(noteId: string) {
    const next = new Set(collapsedIds);
    if (!next.delete(noteId)) {
      next.add(noteId);
    }
    save(next);
  }

  function reveal(ancestorIds: string[]) {
    const isHidden = ancestorIds.some((id) => collapsedIds.has(id));
    if (isHidden) {
      save(new Set([...collapsedIds].filter((id) => !ancestorIds.includes(id))));
    }
  }

  return { collapsedIds, toggle, reveal };
}

function readCollapsed(courseId: string): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_PREFIX + courseId) ?? "[]");
    if (Array.isArray(saved)) {
      return new Set(saved.filter((id) => typeof id === "string"));
    }
  } catch {
    return new Set();
  }
  return new Set();
}
