"use client";

import { ChevronDown, Pencil, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { keycapStyles } from "@/components/ui/keycap";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { ConfirmModal } from "@/components/ui/modal";
import { Surface } from "@/components/ui/surface";
import type { Note, DocumentLocation } from "@/types/api";
import { cn } from "@/utils/cn";
import { locationLabel, pageKeycapLabel } from "@/utils/locations";

import { useDeleteNote } from "../api/delete-note";
import { useUpdateNote } from "../api/update-note";
import { useFocusAfter } from "../hooks/use-focus-after";
import { NoteForm } from "./note-form";

type NoteItemProps = {
  note: Note;
  location: DocumentLocation;
  startsExpanded: boolean;
  isEditing: boolean;
  canEdit: boolean;
  onGoToLocation: (location: DocumentLocation) => void;
  onEdit: () => void;
  onCloseEditor: () => void;
  onUnsavedChange: (hasUnsaved: boolean) => void;
  onDeleted: () => void;
};

export function NoteItem({
  note,
  location,
  startsExpanded,
  isEditing,
  canEdit,
  onGoToLocation,
  onEdit,
  onCloseEditor,
  onUnsavedChange,
  onDeleted,
}: NoteItemProps) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(startsExpanded);
  const updateNote = useUpdateNote({ mutationConfig: { onSuccess: closeEditor, meta: { showsErrorInForm: true } } });
  const deleteNote = useDeleteNote({ mutationConfig: { onSuccess: onDeleted } });
  const toggle = useFocusAfter<HTMLButtonElement>(isEditing);
  const bodyId = useId();

  function closeEditor() {
    setIsExpanded(true);
    onCloseEditor();
  }

  function startEditing() {
    updateNote.reset();
    onEdit();
  }

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteNote.mutate({ documentId: note.document_id, noteId: note.id });
  }

  if (isEditing) {
    return (
      <Surface as="li" padding="md">
        <NoteForm
          label={`Edit ${note.title}`}
          initialDraft={{ title: note.title, content: note.content }}
          isPending={updateNote.isPending}
          error={updateNote.error}
          onSave={(data) => updateNote.mutate({ noteId: note.id, data })}
          onCancel={onCloseEditor}
          onUnsavedChange={onUnsavedChange}
        />
      </Surface>
    );
  }

  const pageName = locationLabel(location);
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
        <span className="z-10 flex h-7 items-center">
          <button
            type="button"
            title={pageName}
            aria-label={`Go to ${pageName.toLowerCase()}`}
            onClick={() => onGoToLocation(location)}
            className={keycapStyles({ isInteractive: true, className: "top-0 ml-0 before:absolute before:-inset-2" })}
          >
            {pageKeycapLabel(location)}
          </button>
        </span>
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
            <IconButton label={`Edit ${note.title}`} size="sm" disabled={!canEdit} onClick={startEditing}>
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
            <MarkdownContent
              content={note.content}
              citations={note.citations}
              currentDocumentId={note.document_id}
            />
          </div>
        </div>
      </div>
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete note?"
        message={`“${note.title}” is removed from the document. This cannot be undone.`}
        confirmLabel="Delete"
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </Surface>
  );
}
