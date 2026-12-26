"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { Surface } from "@/components/ui/surface";
import type { DocumentLocation, FileType } from "@/types/api";
import { locationLabel, pageLocation } from "@/utils/locations";

import { useCreateAnnotation } from "../api/create-annotation";
import { useAnnotations } from "../api/get-annotations";
import { useFocusAfter } from "../hooks/use-focus-after";
import { AnnotationForm } from "./annotation-form";
import { AnnotationItem } from "./annotation-item";

type Editor = { kind: "new"; page: number } | { kind: "edit"; annotationId: string };

type AnnotationsPanelProps = {
  documentId: string;
  fileType: FileType;
  currentPage: number;
  onGoToLocation: (location: DocumentLocation) => void;
  onUnsavedChange: (hasUnsaved: boolean) => void;
  onDeleted: () => void;
};

export function AnnotationsPanel({
  documentId,
  fileType,
  currentPage,
  onGoToLocation,
  onUnsavedChange,
  onDeleted,
}: AnnotationsPanelProps) {
  const annotationsQuery = useAnnotations({ documentId });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const createAnnotation = useCreateAnnotation({
    mutationConfig: {
      onSuccess: (annotation) => {
        setCreatedId(annotation.id);
        setEditor(null);
      },
      meta: { showsErrorInForm: true },
    },
  });
  const addButton = useFocusAfter<HTMLButtonElement>(editor?.kind === "new");

  if (annotationsQuery.isPending) {
    return <p role="status" className="text-fg-muted">Loading annotations…</p>;
  }

  if (!annotationsQuery.data) {
    return <LoadError message="Couldn’t load annotations." onRetry={annotationsQuery.refetch} />;
  }

  const annotations = annotationsQuery.data.toSorted((a, b) => a.page - b.page);

  function startNew() {
    createAnnotation.reset();
    setEditor({ kind: "new", page: currentPage });
  }

  return (
    <section aria-labelledby="annotations-heading" className="flex flex-col gap-2">
      <h2 id="annotations-heading" className="sr-only">
        Annotations
      </h2>
      {editor?.kind !== "new" && (
        <Button ref={addButton} className="w-full" disabled={editor !== null} onClick={startNew}>
          <Plus />
          Add annotation
        </Button>
      )}
      {editor?.kind === "new" && (
        <Surface padding="md" className="flex flex-col gap-3">
          <h3 className="text-xs text-fg-muted">New on {locationLabel(pageLocation(fileType, editor.page)).toLowerCase()}</h3>
          <AnnotationForm
            label="New annotation"
            initialDraft={{ title: "", content: "" }}
            isPending={createAnnotation.isPending}
            error={createAnnotation.error}
            onSave={(draft) => createAnnotation.mutate({ documentId, data: { page: editor.page, ...draft } })}
            onCancel={() => setEditor(null)}
            onUnsavedChange={onUnsavedChange}
          />
        </Surface>
      )}
      {annotations.length > 0 && (
        <ul role="list" className="flex flex-col gap-2">
          {annotations.map((annotation) => (
            <AnnotationItem
              key={annotation.id}
              annotation={annotation}
              location={pageLocation(fileType, annotation.page)}
              startsExpanded={annotation.id === createdId}
              isEditing={editor?.kind === "edit" && editor.annotationId === annotation.id}
              canEdit={editor === null}
              onGoToLocation={onGoToLocation}
              onEdit={() => setEditor({ kind: "edit", annotationId: annotation.id })}
              onCloseEditor={() => setEditor(null)}
              onUnsavedChange={onUnsavedChange}
              onDeleted={onDeleted}
            />
          ))}
        </ul>
      )}
      {annotations.length === 0 && editor === null && (
        <EmptyState
          size="panel"
          headingLevel="h3"
          title="No annotations yet"
          message="Add one to the page you’re reading, or save a reply from the Chat tab."
        />
      )}
    </section>
  );
}
