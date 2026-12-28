import { useState } from "react";
import { useForm } from "react-hook-form";

import type { Note } from "@/types/api";

import { useCreateNote } from "../api/create-note";
import { useMoveNote } from "../api/move-note";
import { useUpdateNote } from "../api/update-note";
import type { NewNotePlace } from "../utils/heading-levels";
import type { OutlineRow, Place } from "../utils/outline";

export type NoteDraft = { title: string; content: string };

type OpenEditor = {
  noteId: string | null;
  anchorId: string | null;
  level: number;
  initialLevel: number;
};

const EMPTY_DRAFT: NoteDraft = { title: "", content: "" };

export type NotesEditor = ReturnType<typeof useNotesEditor>;

export function useNotesEditor(courseId: string, onSaved: (note: Note) => void) {
  const [open, setOpen] = useState<OpenEditor | null>(null);
  const mutationConfig = {
    onSuccess: (note: Note) => {
      setOpen(null);
      onSaved(note);
    },
    meta: { showsErrorInForm: true },
  };
  const createNote = useCreateNote({ mutationConfig });
  const updateNote = useUpdateNote({ mutationConfig });
  const moveNote = useMoveNote();
  const form = useForm<NoteDraft>({ defaultValues: EMPTY_DRAFT });
  const hasNewText = form.formState.isDirty;
  const isNew = open?.noteId === null;
  const hasNewLevel = !isNew && open?.level !== open?.initialLevel;

  function start(noteId: string | null, anchorId: string | null, level: number, initial: NoteDraft) {
    createNote.reset();
    updateNote.reset();
    form.reset(initial);
    setOpen({ noteId, anchorId, level, initialLevel: level });
  }

  function readDraft() {
    const { title, content } = form.getValues();
    return { title: title.trim(), content };
  }

  function saveNew({ parentId, afterId }: NewNotePlace) {
    createNote.mutate({ courseId, data: { ...readDraft(), parent_id: parentId, after_id: afterId } });
  }

  function saveEdit(noteId: string, place: Place | undefined) {
    updateNote.mutate(
      { noteId, data: readDraft() },
      {
        onSuccess: () => {
          if (hasNewLevel && place) {
            moveNote.mutate({ courseId, noteId, place });
          }
        },
      },
    );
  }

  return {
    isOpen: open !== null,
    isNew,
    editedId: open?.noteId ?? null,
    anchorId: open?.anchorId ?? null,
    level: open?.level ?? 1,
    form,
    hasUnsaved: open !== null && (hasNewText || hasNewLevel),
    isPending: createNote.isPending || updateNote.isPending,
    error: createNote.error ?? updateNote.error,
    startNew: (anchorId: string | null, level: number) => start(null, anchorId, level, EMPTY_DRAFT),
    startEditing: ({ note, depth }: OutlineRow) => {
      start(note.id, null, depth, { title: note.title, content: note.content });
    },
    changeLevel: (level: number) => setOpen((current) => current && { ...current, level }),
    saveNew,
    saveEdit,
    close: () => setOpen(null),
  };
}
