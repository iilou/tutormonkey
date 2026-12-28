import { closestCenter, DndContext, DragOverlay } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { SearchField } from "@/components/ui/search-field";
import { Surface } from "@/components/ui/surface";
import { useStableCallback } from "@/hooks/use-stable-callback";

import { useCollapsedSections } from "../hooks/use-collapsed-sections";
import { useOutlineDrag } from "../hooks/use-outline-drag";
import { useSeenSections } from "../hooks/use-seen-sections";
import { findAncestorIds, hideCollapsed, searchOutline } from "../utils/outline";
import { NewSectionButton } from "./new-section-button";
import { useNotesContext } from "./notes-context";
import { OutlineRow } from "./outline-row";

export function NotesOutline() {
  const { courseId, rows, editor, navigation, move } = useNotesContext();
  const { selectedId, outlineTopRef } = navigation;
  const contextId = useId();
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const { collapsedIds, toggle, reveal } = useCollapsedSections(courseId);
  const isSearching = query.trim() !== "";
  const visibleRows = useMemo(() => hideCollapsed(rows, collapsedIds), [rows, collapsedIds]);
  const { draggableRows, draggedRow, drop, dropMessage, contextProps } = useOutlineDrag({ rows, visibleRows, onMove: move });
  const shownRows = isSearching ? searchOutline(rows, query) : draggableRows;
  const shownIds = useMemo(() => shownRows.map((row) => row.note.id), [shownRows]);
  const seenIds = useSeenSections({ area: list, noteIds: shownIds, startId: selectedId });
  const open = useStableCallback(navigation.open);
  const toggleRow = useStableCallback(toggle);

  if (selectedId !== revealedId) {
    setRevealedId(selectedId);
    reveal(findAncestorIds(rows, selectedId ?? ""));
  }

  useEffect(() => {
    if (list.current) {
      list.current.scrollTop = outlineTopRef.current;
    }
  }, [outlineTopRef]);

  useEffect(() => {
    list.current?.querySelector("[aria-current=true]")?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 items-center gap-2 px-4">
        <SearchField label="Find a section" value={query} onChange={setQuery} className="flex-1" />
        <NewSectionButton />
      </div>
      <div
        ref={list}
        onScroll={(event) => {
          outlineTopRef.current = event.currentTarget.scrollTop;
        }}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pr-3 pb-4 pl-1"
      >
        <DndContext id={contextId} collisionDetection={closestCenter} {...contextProps}>
          <SortableContext items={shownIds} strategy={verticalListSortingStrategy}>
            <ul role="list" aria-label="Outline" className="flex min-w-0 flex-col gap-0.5">
              {shownRows.map((row) => (
                <OutlineRow
                  key={row.note.id}
                  row={row}
                  depth={draggedRow === row && drop ? drop.depth : row.depth}
                  isSelected={row.note.id === selectedId}
                  isCollapsed={collapsedIds.has(row.note.id)}
                  isFound={isSearching}
                  isSeen={seenIds.has(row.note.id)}
                  isLocked={editor.isOpen}
                  onOpen={open}
                  onToggle={toggleRow}
                />
              ))}
            </ul>
          </SortableContext>
          {createPortal(
            <DragOverlay dropAnimation={null}>
              {draggedRow && (
                <Surface variant="floating" className="truncate px-3 py-1.5 text-sm text-fg">
                  {draggedRow.note.title}
                </Surface>
              )}
            </DragOverlay>,
            document.body,
          )}
        </DndContext>
        <p aria-live="assertive" className="sr-only">
          {dropMessage}
        </p>
        {isSearching && shownRows.length === 0 && (
          <p role="status" className="px-3 text-fg-muted">
            No section has “{query.trim()}” in its title.
          </p>
        )}
      </div>
    </div>
  );
}
