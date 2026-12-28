import { findDropPlace } from "./drop-place";
import { countLevels, findAncestorIds, findBranch, findRow, MAX_DEPTH, type OutlineRow, type Place } from "./outline";

export type NewNotePlace = { level: number; parentId: string | null; afterId: string | null };

export const HEADING_LEVELS = Array.from({ length: MAX_DEPTH }, (_, index) => index + 1);

export function findNewPlaces(rows: OutlineRow[], anchorId: string | null): NewNotePlace[] {
  const anchor = findRow(rows, anchorId);
  if (!anchor) {
    return [{ level: 1, parentId: null, afterId: null }];
  }
  const chain = [...findAncestorIds(rows, anchor.note.id).reverse(), anchor.note.id];
  const possibleLevels = HEADING_LEVELS.filter((level) => level <= anchor.depth + 1);
  return possibleLevels.map((level) => ({
    level,
    parentId: chain[level - 2] ?? null,
    afterId: chain[level - 1] ?? null,
  }));
}

export function findLevelChanges(rows: OutlineRow[], noteId: string): (Place & { depth: number })[] {
  const branch = findBranch(rows, noteId);
  const rowsWithoutInside = rows.filter((row) => row === branch[0] || !branch.includes(row));
  return HEADING_LEVELS.flatMap((level) => {
    const place = findDropPlace({
      rows: rowsWithoutInside,
      noteId,
      overId: noteId,
      levelsMoved: level - (branch[0]?.depth ?? 1),
      branchLevels: countLevels(branch),
    });
    return place?.depth === level ? [place] : [];
  });
}
