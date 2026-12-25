"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import type { DocumentLocation, FileType } from "@/types/api";
import { locationLabel, pageLocation } from "@/utils/locations";

import { useCreateAnnotation } from "../api/create-annotation";
import { useAnnotations } from "../api/get-annotations";
import { useFocusAfter } from "../hooks/use-focus-after";
import { groupByPage } from "../utils/group-by-page";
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
    },
  });
  const addButton = useFocusAfter<HTMLButtonElement>(editor?.kind === "new");

  if (annotationsQuery.isPending) {
    return <p role="status" className="text-fg-muted">Loading annotations…</p>;
  }

  if (!annotationsQuery.data) {
    return (
      <p role="alert" className="text-danger">
        Couldn’t load annotations.{" "}
        <Button variant="link" onClick={() => annotationsQuery.refetch()}>
          Retry annotations
        </Button>
      </p>
    );
  }

  const groups = groupByPage(annotationsQuery.data);

  function nameOf(page: number) {
    return locationLabel(pageLocation(fileType, page));
  }

  function startNew() {
    createAnnotation.reset();
    setEditor({ kind: "new", page: currentPage });
  }

  return (
    <section aria-labelledby="annotations-heading" className="flex flex-col gap-5">
      <header className="flex items-center justify-between gap-2">
        <h2 id="annotations-heading" className="text-sm tracking-[-0.01em]">
          Annotations
        </h2>
        <Button ref={addButton} size="sm" disabled={editor !== null} onClick={startNew}>
          <Plus />
          Add
        </Button>
      </header>
      {editor?.kind === "new" && (
        <Surface variant="inset" padding="md" className="flex flex-col gap-3">
          <h3 className="text-xs text-fg-muted">New on {nameOf(editor.page).toLowerCase()}</h3>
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
      {groups.map((group) => (
        <section key={group.page} aria-label={nameOf(group.page)} className="flex flex-col gap-2">
          <h3 className="flex items-baseline gap-2 text-xs text-fg-muted">
            <Button
              variant="link"
              className="text-xs no-underline hover:underline"
              onClick={() => onGoToLocation(pageLocation(fileType, group.page))}
            >
              {nameOf(group.page)}
            </Button>
            {group.page === currentPage && <span>Current</span>}
          </h3>
          <ul role="list" className="flex flex-col gap-2">
            {group.annotations.map((annotation) => (
              <AnnotationItem
                key={annotation.id}
                annotation={annotation}
                startsExpanded={annotation.id === createdId}
                isEditing={editor?.kind === "edit" && editor.annotationId === annotation.id}
                canEdit={editor === null}
                onEdit={() => setEditor({ kind: "edit", annotationId: annotation.id })}
                onCloseEditor={() => setEditor(null)}
                onUnsavedChange={onUnsavedChange}
                onDeleted={onDeleted}
              />
            ))}
          </ul>
        </section>
      ))}
      {groups.length === 0 && editor === null && (
        <Surface variant="inset" padding="md">
          <p className="text-fg">No annotations.</p>
          <p className="mt-1 text-fg-muted">Add one to the page you’re reading, or save a reply from the Chat tab.</p>
        </Surface>
      )}
    </section>
  );
}
