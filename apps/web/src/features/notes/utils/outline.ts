import type { Note } from "@/types/api";

export const MAX_DEPTH = 4;

export type OutlineRow = {
  note: Note;
  depth: number;
  path: string[];
  hasChildren: boolean;
};

export type Place = { parentId: string | null; beforeId: string | null };

export function toOutline(notes: Note[]): OutlineRow[] {
  const paths = new Map<string, string[]>();
  const parentIds = new Set(notes.map((note) => note.parent_id));
  return notes.map((note) => {
    const path = [...(paths.get(note.parent_id ?? "") ?? []), note.title];
    paths.set(note.id, path);
    return { note, depth: path.length, path, hasChildren: parentIds.has(note.id) };
  });
}

export function findRow(rows: OutlineRow[], noteId: string | null) {
  return rows.find((row) => row.note.id === noteId);
}

export function findBranch(rows: OutlineRow[], noteId: string): OutlineRow[] {
  const start = rows.findIndex((row) => row.note.id === noteId);
  if (start === -1) {
    return [];
  }
  const rest = rows.slice(start + 1);
  const length = rest.findIndex((row) => row.depth <= rows[start].depth);
  if (length === -1) {
    return rows.slice(start);
  }
  return rows.slice(start, start + 1 + length);
}

export function countLevels(branch: OutlineRow[]) {
  const top = branch[0]?.depth ?? 1;
  return Math.max(...branch.map((row) => row.depth), top) - top + 1;
}

export function hideCollapsed(rows: OutlineRow[], collapsedIds: Set<string>): OutlineRow[] {
  const hiddenIds = new Set<string>();
  return rows.filter(({ note }) => {
    const parentId = note.parent_id;
    const isHidden = parentId !== null && (collapsedIds.has(parentId) || hiddenIds.has(parentId));
    if (isHidden) {
      hiddenIds.add(note.id);
    }
    return !isHidden;
  });
}

export function searchOutline(rows: OutlineRow[], query: string): OutlineRow[] {
  const wanted = query.trim().toLocaleLowerCase();
  return rows.filter((row) => row.note.title.toLocaleLowerCase().includes(wanted));
}

export function findAncestorIds(rows: OutlineRow[], noteId: string): string[] {
  const ids: string[] = [];
  let parentId = findRow(rows, noteId)?.note.parent_id ?? null;
  while (parentId !== null) {
    ids.push(parentId);
    parentId = findRow(rows, parentId)?.note.parent_id ?? null;
  }
  return ids;
}

export function findPossibleParents(rows: OutlineRow[], noteId: string): OutlineRow[] {
  const branch = findBranch(rows, noteId);
  const levels = countLevels(branch);
  return rows.filter((row) => !branch.includes(row) && row.depth + levels <= MAX_DEPTH);
}

export function findPlace(rows: OutlineRow[], noteId: string): Place {
  const parentId = findRow(rows, noteId)?.note.parent_id ?? null;
  const siblingIds = rows.filter((row) => row.note.parent_id === parentId).map((row) => row.note.id);
  return { parentId, beforeId: siblingIds[siblingIds.indexOf(noteId) + 1] ?? null };
}

export function moveInOutline(notes: Note[], noteId: string, { parentId, beforeId }: Place): Note[] {
  const rows = toOutline(notes);
  const branch = findBranch(rows, noteId).map((row) => row.note);
  const rest = notes.filter((note) => !branch.includes(note));
  let index = rest.length;
  if (beforeId !== null) {
    index = rest.findIndex((note) => note.id === beforeId);
  } else if (parentId !== null) {
    const parentBranch = findBranch(toOutline(rest), parentId);
    index = rest.findIndex((note) => note.id === parentId) + parentBranch.length;
  }
  const [moved, ...inside] = branch;
  if (!moved || index === -1) {
    return notes;
  }
  return rest.toSpliced(index, 0, { ...moved, parent_id: parentId }, ...inside);
}

export function formatPath(path: string[]) {
  return path.join(" › ");
}

export function describePlace(verb: string, row: OutlineRow) {
  if (row.depth === 1) {
    return `${verb} to the top level as “${row.note.title}”.`;
  }
  return `${verb} to ${formatPath(row.path)}.`;
}
