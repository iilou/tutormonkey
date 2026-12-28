import { arrayMove } from "@dnd-kit/sortable";

import { MAX_DEPTH, type OutlineRow, type Place } from "./outline";

export type DropPlace = Place & { depth: number };

type Drop = {
  rows: OutlineRow[];
  noteId: string;
  overId: string;
  levelsMoved: number;
  branchLevels: number;
};

export function findDropPlace({ rows, noteId, overId, levelsMoved, branchLevels }: Drop): DropPlace | null {
  const from = rows.findIndex((row) => row.note.id === noteId);
  const to = rows.findIndex((row) => row.note.id === overId);
  if (from === -1 || to === -1) {
    return null;
  }
  const order = arrayMove(rows, from, to);
  const above = order.slice(0, to);
  const below = order.slice(to + 1);
  const deepest = Math.min((above.at(-1)?.depth ?? 0) + 1, MAX_DEPTH + 1 - branchLevels);
  const shallowest = below[0]?.depth ?? 1;
  if (shallowest > deepest) {
    return null;
  }
  const depth = Math.max(shallowest, Math.min(rows[from].depth + levelsMoved, deepest));
  const parent = above.findLast((row) => row.depth < depth);
  return { depth, parentId: parent?.note.id ?? null, beforeId: findNextSibling(below, depth) };
}

function findNextSibling(below: OutlineRow[], depth: number) {
  const next = below.find((row) => row.depth <= depth);
  if (next?.depth !== depth) {
    return null;
  }
  return next.note.id;
}
