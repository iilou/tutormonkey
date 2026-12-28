"use client";

import { ChevronDown, Pencil, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { ConfirmModal } from "@/components/ui/modal";
import { Surface } from "@/components/ui/surface";
import type { Note } from "@/types/api";
import { cn } from "@/utils/cn";

import { useDeleteNote } from "../api/delete-note";
import { useFocusAfter } from "../hooks/use-focus-after";
import type { NotesEditor } from "../hooks/use-notes-editor";
import { NoteForm } from "./note-form";

type NoteItemProps = {
  note: Note;
  documentId: string;
  editor: NotesEditor;
  onDeleted: () => void;
};

export function NoteItem({ note, documentId, editor, onDeleted }: NoteItemProps) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(note.id === editor.savedId);
  const deleteNote = useDeleteNote({ mutationConfig: { onSuccess: onDeleted } });
  const isEditing = editor.editedId === note.id;
  const toggle = useFocusAfter<HTMLButtonElement>(isEditing);
  const bodyId = useId();

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteNote.mutate({ courseId: note.course_id, noteId: note.id });
  }

  if (isEditing) {
    return (
      <Surface as="li" padding="md">
        <NoteForm label={`Edit ${note.title}`} editor={editor} />
      </Surface>
    );
  }

  let toggleLabel = `Expand ${note.title}`;
  if (isExpanded) {
    toggleLabel = `Collapse ${note.title}`;
  }

  return (
    <Surface
      as="li"
      className={cn("isolate transition-colors duration-150 ease-out hover:bg-hover", isExpanded && "bg-hover")}
    >
      <div className="relative flex items-start gap-2 px-4 py-2.5">
        <h3 className="min-w-0 flex-1 py-1 text-sm wrap-anywhere">{note.title}</h3>
        <button
          ref={toggle}
          type="button"
          aria-label={toggleLabel}
          aria-expanded={isExpanded}
          aria-controls={bodyId}
          onClick={() => setIsExpanded(!isExpanded)}
          className="absolute inset-0 cursor-pointer rounded-tray"
        />
        {isExpanded && (
          <div className="relative flex animate-fade-in items-center gap-1">
            <IconButton label={`Edit ${note.title}`} size="sm" disabled={editor.isOpen} onClick={() => editor.startEditing(note)}>
              <Pencil />
            </IconButton>
            <IconButton
              label={`Delete ${note.title}`}
              size="sm"
              className="hover:text-danger"
              disabled={deleteNote.isPending}
              onClick={() => setIsConfirmOpen(true)}
            >
              <Trash2 />
            </IconButton>
          </div>
        )}
        <span className="pointer-events-none flex h-7 items-center">
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 text-fg-secondary transition-transform duration-200 ease-out-soft",
              isExpanded && "rotate-180",
            )}
          />
        </span>
      </div>
      <div
        id={bodyId}
        inert={!isExpanded}
        className={cn(
          "grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-out-soft",
          isExpanded && "grid-rows-[1fr]",
        )}
      >
        <div className="min-h-0 min-w-0 overflow-hidden">
          <div className="px-4 pt-1 pb-4">
            <MarkdownContent content={note.content} citations={note.citations} currentDocumentId={documentId} />
          </div>
        </div>
      </div>
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete note?"
        message={`“${note.title}” is deleted permanently.`}
        confirmLabel="Delete"
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </Surface>
  );
}
