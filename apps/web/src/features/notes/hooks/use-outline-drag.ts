import {
  type Announcements,
  type DragMoveEvent,
  KeyboardCode,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useState } from "react";

import { type DropPlace, findDropPlace } from "../utils/drop-place";
import { countLevels, findBranch, findPlace, findRow, type OutlineRow, type Place } from "../utils/outline";

export const INDENT = 16;
const DRAG_START_DISTANCE = 4;

type Drag = { noteId: string; overId: string; levelsMoved: number };

type OutlineDragOptions = {
  rows: OutlineRow[];
  visibleRows: OutlineRow[];
  onMove: (noteId: string, place: Place) => void;
};

export function useOutlineDrag({ rows, visibleRows, onMove }: OutlineDragOptions) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_START_DISTANCE } }),
    useSensor(KeyboardSensor, { coordinateGetter: moveByRowOrLevel }),
  );

  let draggableRows = visibleRows;
  if (drag) {
    const branch = findBranch(rows, drag.noteId);
    draggableRows = visibleRows.filter((row) => row.note.id === drag.noteId || !branch.includes(row));
  }

  function findDrop({ active, over, delta }: Pick<DragMoveEvent, "active" | "over" | "delta">) {
    const noteId = String(active.id);
    const branch = findBranch(rows, noteId);
    return findDropPlace({
      rows: visibleRows.filter((row) => row.note.id === noteId || !branch.includes(row)),
      noteId,
      overId: String(over?.id ?? noteId),
      levelsMoved: Math.round(delta.x / INDENT),
      branchLevels: countLevels(branch),
    });
  }

  const drop = drag && findDropPlace({
    ...drag,
    rows: draggableRows,
    branchLevels: countLevels(findBranch(rows, drag.noteId)),
  });
  const dropMessage = drag && describeDrop(rows, drag.noteId, drop);
  const titleOf = (id: string | number) => findRow(rows, String(id))?.note.title ?? "Section";
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${titleOf(active.id)}.`,
    onDragOver: () => undefined,
    onDragEnd: ({ active }) => `Dropped ${titleOf(active.id)}.`,
    onDragCancel: ({ active }) => `${titleOf(active.id)} went back to its place.`,
  };

  return {
    draggableRows,
    draggedRow: drag && findRow(rows, drag.noteId),
    drop,
    dropMessage,
    contextProps: {
      sensors,
      accessibility: { announcements },
      onDragStart: ({ active }: Pick<DragMoveEvent, "active">) => {
        setDrag({ noteId: String(active.id), overId: String(active.id), levelsMoved: 0 });
      },
      onDragMove: ({ active, over, delta }: DragMoveEvent) => {
        const next = {
          noteId: String(active.id),
          overId: String(over?.id ?? active.id),
          levelsMoved: Math.round(delta.x / INDENT),
        };
        setDrag((current) => (current && isSameDrag(current, next) ? current : next));
      },
      onDragEnd: (event: Pick<DragMoveEvent, "active" | "over" | "delta">) => {
        setDrag(null);
        const noteId = String(event.active.id);
        const place = findDrop(event);
        const current = findPlace(rows, noteId);
        if (place && (place.parentId !== current.parentId || place.beforeId !== current.beforeId)) {
          onMove(noteId, { parentId: place.parentId, beforeId: place.beforeId });
        }
      },
      onDragCancel: () => setDrag(null),
    },
  };
}

const moveByRowOrLevel: KeyboardCoordinateGetter = (event, options) => {
  const { currentCoordinates } = options;
  if (event.code === KeyboardCode.Left) {
    return { ...currentCoordinates, x: currentCoordinates.x - INDENT };
  }
  if (event.code === KeyboardCode.Right) {
    return { ...currentCoordinates, x: currentCoordinates.x + INDENT };
  }
  const next = sortableKeyboardCoordinates(event, options);
  return next && { ...next, x: currentCoordinates.x };
};

function isSameDrag(first: Drag, second: Drag) {
  return first.overId === second.overId && first.levelsMoved === second.levelsMoved;
}

function describeDrop(rows: OutlineRow[], noteId: string, drop: DropPlace | null) {
  const title = findRow(rows, noteId)?.note.title ?? "Section";
  if (!drop) {
    return `${title} can’t go here.`;
  }
  let place = "at the top level";
  const parent = findRow(rows, drop.parentId);
  if (parent) {
    place = `inside ${parent.note.title}`;
  }
  const next = findRow(rows, drop.beforeId);
  if (next) {
    return `${title} goes ${place}, before ${next.note.title}.`;
  }
  return `${title} goes last ${place}.`;
}
