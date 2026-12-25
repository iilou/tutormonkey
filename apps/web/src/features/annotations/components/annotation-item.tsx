"use client";

import { ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { ConfirmModal } from "@/components/ui/modal";
import { Surface } from "@/components/ui/surface";
import type { Annotation } from "@/types/api";
import { formatDateTime } from "@/utils/format";

import { useDeleteAnnotation } from "../api/delete-annotation";
import { useUpdateAnnotation } from "../api/update-annotation";
import { useFocusAfter } from "../hooks/use-focus-after";
import { AnnotationForm } from "./annotation-form";

type AnnotationItemProps = {
  annotation: Annotation;
  startsExpanded: boolean;
  isEditing: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onCloseEditor: () => void;
  onUnsavedChange: (hasUnsaved: boolean) => void;
  onDeleted: () => void;
};

export function AnnotationItem({
  annotation,
  startsExpanded,
  isEditing,
  canEdit,
  onEdit,
  onCloseEditor,
  onUnsavedChange,
  onDeleted,
}: AnnotationItemProps) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(startsExpanded);
  const updateAnnotation = useUpdateAnnotation({ mutationConfig: { onSuccess: closeEditor } });
  const deleteAnnotation = useDeleteAnnotation({ mutationConfig: { onSuccess: onDeleted } });
  const toggle = useFocusAfter<HTMLButtonElement>(isEditing);
  const bodyId = useId();

  function closeEditor() {
    setIsExpanded(true);
    onCloseEditor();
  }

  function startEditing() {
    updateAnnotation.reset();
    onEdit();
  }

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteAnnotation.mutate({ documentId: annotation.document_id, annotationId: annotation.id });
  }

  if (isEditing) {
    return (
      <Surface as="li" variant="inset" padding="md">
        <AnnotationForm
          label={`Edit ${annotation.title}`}
          initialDraft={{ title: annotation.title, content: annotation.content }}
          isPending={updateAnnotation.isPending}
          error={updateAnnotation.error}
          onSave={(data) => updateAnnotation.mutate({ annotationId: annotation.id, data })}
          onCancel={onCloseEditor}
          onUnsavedChange={onUnsavedChange}
        />
      </Surface>
    );
  }

  let toggleLabel = `Expand ${annotation.title}`;
  let ToggleIcon = ChevronDown;
  if (isExpanded) {
    toggleLabel = `Collapse ${annotation.title}`;
    ToggleIcon = ChevronUp;
  }

  return (
    <Surface as="li" variant="inset" padding="md" className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <h4 className="min-w-0 flex-1 py-1 text-sm leading-snug font-medium wrap-anywhere text-fg">{annotation.title}</h4>
        <div className="-mr-1 flex items-center gap-1">
          <IconButton label={`Edit ${annotation.title}`} size="sm" disabled={!canEdit} onClick={startEditing}>
            <Pencil />
          </IconButton>
          <IconButton
            label={`Delete ${annotation.title}`}
            size="sm"
            className="hover:text-danger"
            disabled={deleteAnnotation.isPending}
            onClick={() => setIsConfirmOpen(true)}
          >
            <Trash2 />
          </IconButton>
          <IconButton
            ref={toggle}
            label={toggleLabel}
            size="sm"
            aria-expanded={isExpanded}
            aria-controls={bodyId}
            onClick={() => setIsExpanded(!isExpanded)}
          >
            <ToggleIcon />
          </IconButton>
        </div>
      </div>
      <div id={bodyId} hidden={!isExpanded} className="space-y-3">
        <MarkdownContent
          content={annotation.content}
          citations={annotation.citations}
          currentDocumentId={annotation.document_id}
        />
        <time dateTime={annotation.created_at} className="block text-xs text-fg-muted">
          {formatDateTime(annotation.created_at)}
        </time>
      </div>
      {deleteAnnotation.error && (
        <p role="alert" className="text-danger">
          {deleteAnnotation.error.message}
        </p>
      )}
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete annotation?"
        message={`“${annotation.title}” is removed from the document. This cannot be undone.`}
        confirmLabel="Delete"
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </Surface>
  );
}
