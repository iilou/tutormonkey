"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { Surface } from "@/components/ui/surface";
import type { DocumentLocation, FileType } from "@/types/api";
import { locationLabel, pageLocation } from "@/utils/locations";

import { useCreateNote } from "../api/create-note";
import { useNotes } from "../api/get-notes";
import { useFocusAfter } from "../hooks/use-focus-after";
import { NoteForm } from "./note-form";
import { NoteItem } from "./note-item";

type Editor = { kind: "new"; page: number } | { kind: "edit"; noteId: string };

type NotesPanelProps = {
  documentId: string;
  fileType: FileType;
  currentPage: number;
  onGoToLocation: (location: DocumentLocation) => void;
  onUnsavedChange: (hasUnsaved: boolean) => void;
  onDeleted: () => void;
};

export function NotesPanel({
  documentId,
  fileType,
  currentPage,
  onGoToLocation,
  onUnsavedChange,
  onDeleted,
}: NotesPanelProps) {
  const notesQuery = useNotes({ documentId });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const createNote = useCreateNote({
    mutationConfig: {
      onSuccess: (note) => {
        setCreatedId(note.id);
        setEditor(null);
      },
      meta: { showsErrorInForm: true },
    },
  });
  const addButton = useFocusAfter<HTMLButtonElement>(editor?.kind === "new");

  if (notesQuery.isPending) {
    return <p role="status" className="text-fg-muted">Loading notes…</p>;
  }

  if (!notesQuery.data) {
    return <LoadError message="Couldn’t load notes." onRetry={notesQuery.refetch} />;
  }

  const notes = notesQuery.data.toSorted((a, b) => a.page - b.page);

  function startNew() {
    createNote.reset();
    setEditor({ kind: "new", page: currentPage });
  }

  return (
    <section aria-labelledby="notes-heading" className="flex flex-col gap-2">
      <h2 id="notes-heading" className="sr-only">
        Notes
      </h2>
      {editor?.kind !== "new" && (
        <Button ref={addButton} className="w-full" disabled={editor !== null} onClick={startNew}>
          <Plus />
          Add note
        </Button>
      )}
      {editor?.kind === "new" && (
        <Surface padding="md" className="flex flex-col gap-3">
          <h3 className="text-xs text-fg-muted">New on {locationLabel(pageLocation(fileType, editor.page)).toLowerCase()}</h3>
          <NoteForm
            label="New note"
            initialDraft={{ title: "", content: "" }}
            isPending={createNote.isPending}
            error={createNote.error}
            onSave={(draft) => createNote.mutate({ documentId, data: { page: editor.page, ...draft } })}
            onCancel={() => setEditor(null)}
            onUnsavedChange={onUnsavedChange}
          />
        </Surface>
      )}
      {notes.length > 0 && (
        <ul role="list" className="flex flex-col gap-2">
          {notes.map((note) => (
            <NoteItem
              key={note.id}
              note={note}
              location={pageLocation(fileType, note.page)}
              startsExpanded={note.id === createdId}
              isEditing={editor?.kind === "edit" && editor.noteId === note.id}
              canEdit={editor === null}
              onGoToLocation={onGoToLocation}
              onEdit={() => setEditor({ kind: "edit", noteId: note.id })}
              onCloseEditor={() => setEditor(null)}
              onUnsavedChange={onUnsavedChange}
              onDeleted={onDeleted}
            />
          ))}
        </ul>
      )}
      {notes.length === 0 && editor === null && (
        <EmptyState
          size="panel"
          headingLevel="h3"
          title="No notes yet"
          message="Add one to the page you’re reading, or save a reply from the Chat tab."
        />
      )}
    </section>
  );
}
