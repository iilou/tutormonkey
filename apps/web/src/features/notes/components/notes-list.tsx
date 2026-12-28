import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { Surface } from "@/components/ui/surface";

import { useNotes } from "../api/get-notes";
import type { NotesEditor } from "../hooks/use-notes-editor";
import { NoteForm } from "./note-form";
import { NoteItem } from "./note-item";

type NotesListProps = {
  courseId: string;
  documentId: string;
  editor: NotesEditor;
  onDeleted: () => void;
};

export function NotesList({ courseId, documentId, editor, onDeleted }: NotesListProps) {
  const notesQuery = useNotes({ courseId });

  if (notesQuery.isPending) {
    return (
      <p role="status" className="text-fg-muted">
        Loading notes…
      </p>
    );
  }

  if (!notesQuery.data) {
    return <LoadError message="Couldn’t load notes." onRetry={notesQuery.refetch} />;
  }

  const notes = notesQuery.data;

  return (
    <div className="flex flex-col gap-2">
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
      {notes.length === 0 && !editor.isOpen && (
        <EmptyState
          size="panel"
          headingLevel="h3"
          title="No notes yet"
          message="Every document in this course shares its notes. Write one, or save a reply from the chat."
        />
      )}
    </div>
  );
}
