import { createContext, use, useMemo } from "react";

import { useStableCallback } from "@/hooks/use-stable-callback";

import type { NotesWorkspace } from "../hooks/use-notes-workspace";
import { findBranch, type OutlineRow } from "../utils/outline";
import type { NoteDialog } from "./notes-context";

export type SectionActions = {
  edit: (row: OutlineRow) => void;
  addInside: (row: OutlineRow) => void;
  openDialog: (dialog: NoteDialog) => void;
};

export const SectionActionsContext = createContext<SectionActions | null>(null);

type SectionActionsOptions = {
  rows: OutlineRow[];
  workspace: NotesWorkspace;
  openDialog: (dialog: NoteDialog) => void;
};

export function useSectionActions({ rows, workspace, openDialog }: SectionActionsOptions): SectionActions {
  const { editor, navigation } = workspace;
  const edit = useStableCallback((row: OutlineRow) => {
    editor.startEditing(row);
    navigation.open(row.note.id);
  });
  const addInside = useStableCallback((row: OutlineRow) => {
    const last = findBranch(rows, row.note.id).at(-1) ?? row;
    editor.startNew(last.note.id, row.depth + 1);
    navigation.showReading();
  });
  return useMemo(() => ({ edit, addInside, openDialog }), [edit, addInside, openDialog]);
}

export function useSectionActionsContext() {
  const actions = use(SectionActionsContext);
  if (!actions) {
    throw new Error("Section menus need a SectionActionsContext.");
  }
  return actions;
}
