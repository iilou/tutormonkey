"use client";

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { Surface } from "@/components/ui/surface";

import { useNotes } from "../api/get-notes";
import { useFocusAfter } from "../hooks/use-focus-after";
import type { NotesEditor } from "../hooks/use-notes-editor";
import { NoteForm } from "./note-form";
import { NoteItem } from "./note-item";

type NotesPanelProps = {
  courseId: string;
  documentId: string;
  editor: NotesEditor;
  onDeleted: () => void;
};

export function NotesPanel({ courseId, documentId, editor, onDeleted }: NotesPanelProps) {
  const notesQuery = useNotes({ courseId });
  const newButton = useFocusAfter<HTMLButtonElement>(editor.isNew);
  const notes = notesQuery.data ?? [];
  const isEmpty = notesQuery.isSuccess && notes.length === 0;

  return (
    <section aria-labelledby="notes-heading" className="flex h-full min-h-0 flex-col">
      <h2 id="notes-heading" className="sr-only">
        Notes
      </h2>
      <div className="flex shrink-0 items-center justify-end gap-2 px-4 py-2">
        <Button ref={newButton} size="sm" disabled={!notesQuery.data || editor.isOpen} onClick={editor.startNew}>
          <Plus />
          New note
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto px-4 pb-4">
        {notesQuery.isPending && (
          <p role="status" className="text-fg-muted">
            Loading notes…
          </p>
        )}
        {notesQuery.isError && !notesQuery.data && (
          <LoadError message="Couldn’t load notes." onRetry={notesQuery.refetch} />
        )}
        {editor.isNew && (
          <Surface padding="md">
            <NoteForm label="New note" editor={editor} />
          </Surface>
        )}
        {notes.length > 0 && (
          <ul role="list" className="flex flex-col gap-2">
            {notes.map((note) => (
              <NoteItem key={note.id} note={note} documentId={documentId} editor={editor} onDeleted={onDeleted} />
            ))}
          </ul>
        )}
        {isEmpty && !editor.isOpen && (
          <EmptyState
            size="panel"
            headingLevel="h3"
            title="No notes yet"
            message="Every document in this course shares its notes. Write one, or save a reply from the chat."
          />
        )}
      </div>
    </section>
  );
}
