"use client";

import { ChevronDown, Pencil, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { keycapStyles } from "@/components/ui/keycap";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { ConfirmModal } from "@/components/ui/modal";
import { Surface } from "@/components/ui/surface";
import type { Annotation, DocumentLocation } from "@/types/api";
import { cn } from "@/utils/cn";
import { locationLabel, pageKeycapLabel } from "@/utils/locations";

import { useDeleteAnnotation } from "../api/delete-annotation";
import { useUpdateAnnotation } from "../api/update-annotation";
import { useFocusAfter } from "../hooks/use-focus-after";
import { AnnotationForm } from "./annotation-form";

type AnnotationItemProps = {
  annotation: Annotation;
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

export function AnnotationItem({
  annotation,
  location,
  startsExpanded,
  isEditing,
  canEdit,
  onGoToLocation,
  onEdit,
  onCloseEditor,
  onUnsavedChange,
  onDeleted,
}: AnnotationItemProps) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(startsExpanded);
  const updateAnnotation = useUpdateAnnotation({ mutationConfig: { onSuccess: closeEditor, meta: { showsErrorInForm: true } } });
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
      <Surface as="li" padding="md">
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

  const pageName = locationLabel(location);
  let toggleLabel = `Expand ${annotation.title}`;
  if (isExpanded) {
    toggleLabel = `Collapse ${annotation.title}`;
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
        <h3 className="min-w-0 flex-1 py-1 text-sm wrap-anywhere">{annotation.title}</h3>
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
              content={annotation.content}
              citations={annotation.citations}
              currentDocumentId={annotation.document_id}
            />
          </div>
        </div>
      </div>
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
