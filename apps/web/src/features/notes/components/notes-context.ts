import { createContext, use } from "react";

import type { FileType } from "@/types/api";

import type { NotesWorkspace } from "../hooks/use-notes-workspace";
import type { OutlineRow, Place } from "../utils/outline";

export type OpenPage = {
  documentId: string;
  documentName: string;
  fileType: FileType;
  page: number;
  pageCount: number | null;
};

export type NoteDialog = { kind: "move" | "link" | "delete"; noteId: string };

export type NotesContextValue = NotesWorkspace & {
  courseId: string;
  rows: OutlineRow[];
  openDocumentId: string;
  isSplit: boolean;
  move: (noteId: string, place: Place) => void;
};

export const NotesContext = createContext<NotesContextValue | null>(null);

export function useNotesContext() {
  const value = use(NotesContext);
  if (!value) {
    throw new Error("Notes components need a NotesContext.");
  }
  return value;
}

