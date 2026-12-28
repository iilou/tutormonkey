import { useState } from "react";

import type { Note } from "@/types/api";

import { useCreateNote } from "../api/create-note";
import { useUpdateNote } from "../api/update-note";

export type NoteDraft = { title: string; content: string };

type OpenEditor = {
  noteId: string | null;
  initial: NoteDraft;
  draft: NoteDraft;
};

const EMPTY_DRAFT: NoteDraft = { title: "", content: "" };

export type NotesEditor = ReturnType<typeof useNotesEditor>;

export function useNotesEditor(courseId: string) {
  const [open, setOpen] = useState<OpenEditor | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const mutationConfig = {
    onSuccess: (note: Note) => {
      setSavedId(note.id);
      setOpen(null);
    },
    meta: { showsErrorInForm: true },
  };
  const createNote = useCreateNote({ mutationConfig });
  const updateNote = useUpdateNote({ mutationConfig });

  function start(noteId: string | null, initial: NoteDraft) {
    createNote.reset();
    updateNote.reset();
    setOpen({ noteId, initial, draft: initial });
  }

  function save() {
    if (!open) {
      return;
    }
    const data = { title: open.draft.title.trim(), content: open.draft.content };
    if (open.noteId === null) {
      createNote.mutate({ courseId, data });
      return;
    }
    updateNote.mutate({ noteId: open.noteId, data });
  }

  const hasChanged = open?.draft.title !== open?.initial.title || open?.draft.content !== open?.initial.content;

  return {
    isOpen: open !== null,
    isNew: open !== null && open.noteId === null,
    editedId: open?.noteId ?? null,
    savedId,
    draft: open?.draft ?? EMPTY_DRAFT,
    hasUnsaved: hasChanged,
    isPending: createNote.isPending || updateNote.isPending,
    error: createNote.error ?? updateNote.error,
    startNew: () => start(null, EMPTY_DRAFT),
    startEditing: (note: Note) => start(note.id, { title: note.title, content: note.content }),
    change: (changes: Partial<NoteDraft>) => {
      setOpen((current) => current && { ...current, draft: { ...current.draft, ...changes } });
    },
    save,
    close: () => setOpen(null),
  };
}
