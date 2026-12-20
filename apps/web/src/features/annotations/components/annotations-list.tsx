"use client";

import { ChevronDown, ChevronUp, FileText, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { IconButton, Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { chipStyles } from "@/components/ui/chip";
import { keycapStyles } from "@/components/ui/keycap";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { ConfirmModal } from "@/components/ui/modal";
import type { Annotation, DocumentLocation } from "@/types/api";
import { formatDateTime } from "@/utils/format";
import { locationLabel, pageKeycapLabel, shortLocationLabel } from "@/utils/locations";

import { useAnnotations } from "../api/get-annotations";
import { useDeleteAnnotation } from "../api/delete-annotation";

type AnnotationsListProps = {
  documentId: string;
  onGoToLocation: (location: DocumentLocation) => void;
};

export function AnnotationsList({ documentId, onGoToLocation }: AnnotationsListProps) {
  const annotationsQuery = useAnnotations({ documentId });

  if (annotationsQuery.isPending) {
    return <p role="status" className="text-fg-muted">Loading annotations…</p>;
  }

  if (annotationsQuery.isError) {
    return (
      <p role="alert" className="text-danger">
        Couldn’t load annotations.{" "}
        <Button variant="link" onClick={() => annotationsQuery.refetch()}>
          Retry annotations
        </Button>
      </p>
    );
  }

  const annotations = annotationsQuery.data;
  let countLabel = `${annotations.length} saved responses`;
  if (annotations.length === 1) {
    countLabel = "1 saved response";
  }

  return (
    <section aria-labelledby="saved-annotations-heading" className="flex flex-col gap-4">
      <header className="flex items-baseline justify-between gap-2">
        <h2 id="saved-annotations-heading" className="text-sm tracking-[-0.01em]">
          Saved annotations
        </h2>
        <p className="text-xs text-fg-muted tabular-nums">{countLabel}</p>
      </header>
      {annotations.length > 0 && (
        <ul role="list" aria-label="Saved annotations" className="flex flex-col gap-4">
          {annotations.map((annotation) => (
            <AnnotationItem key={annotation.id} annotation={annotation} onGoToLocation={onGoToLocation} />
          ))}
        </ul>
      )}
      {annotations.length === 0 && (
        <Surface variant="inset" padding="md">
          <p className="text-fg">No saved annotations.</p>
          <p className="mt-1 text-fg-muted">Save an assistant response from the Chat tab to keep it with this document.</p>
        </Surface>
      )}
    </section>
  );
}

function AnnotationItem({
  annotation,
  onGoToLocation,
}: {
  annotation: Annotation;
  onGoToLocation: (location: DocumentLocation) => void;
}) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const deleteAnnotation = useDeleteAnnotation();
  const bodyId = useId();

  let toggleLabel = "Expand annotation";
  let ToggleIcon = ChevronDown;
  let bodyClassName = "[&>div>*:first-child]:line-clamp-2 [&>div>*:not(:first-child)]:hidden";
  if (isExpanded) {
    toggleLabel = "Collapse annotation";
    ToggleIcon = ChevronUp;
    bodyClassName = "flex flex-col gap-3";
  }

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteAnnotation.mutate({ documentId: annotation.document_id, annotationId: annotation.id });
  }

  return (
    <Surface as="li" variant="inset" padding="md" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <time dateTime={annotation.created_at} className="text-xs text-fg-muted">
          {formatDateTime(annotation.created_at)}
        </time>
        <div className="-mr-1 flex items-center gap-1">
          <IconButton
            label={toggleLabel}
            size="sm"
            aria-expanded={isExpanded}
            aria-controls={bodyId}
            onClick={() => setIsExpanded(!isExpanded)}
          >
            <ToggleIcon />
          </IconButton>
          <IconButton
            label="Delete annotation"
            size="sm"
            className="hover:text-danger"
            disabled={deleteAnnotation.isPending}
            onClick={() => setIsConfirmOpen(true)}
          >
            <Trash2 />
          </IconButton>
        </div>
      </div>
      <div id={bodyId} className={bodyClassName}>
        <MarkdownContent
          content={annotation.content}
          citations={annotation.citations}
          currentDocumentId={annotation.document_id}
        />
        {isExpanded && <AnnotationSources annotation={annotation} onGoToLocation={onGoToLocation} />}
      </div>
      {deleteAnnotation.error && (
        <p role="alert" className="text-danger">
          {deleteAnnotation.error.message}
        </p>
      )}
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete annotation?"
        message="This saved response is removed from the document. This cannot be undone."
        confirmLabel="Delete"
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </Surface>
  );
}

function AnnotationSources({
  annotation,
  onGoToLocation,
}: {
  annotation: Annotation;
  onGoToLocation: (location: DocumentLocation) => void;
}) {
  return (
    <>
      {annotation.sources.length > 0 && (
        <ul aria-label="Supplied context" className="flex min-w-0 flex-wrap gap-2">
          {annotation.sources.map((source) => (
            <li key={locationLabel(source)}>
              <SourceButton source={source} onGoToLocation={onGoToLocation} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SourceButton({
  source,
  onGoToLocation,
}: {
  source: DocumentLocation;
  onGoToLocation: (location: DocumentLocation) => void;
}) {
  const keycapLabel = pageKeycapLabel(source);
  if (keycapLabel) {
    return (
      <button
        type="button"
        className={keycapStyles({ isInteractive: true })}
        onClick={() => onGoToLocation(source)}
      >
        {keycapLabel}
      </button>
    );
  }
  return (
    <button type="button" className={chipStyles({ tone: "source", size: "md" })} onClick={() => onGoToLocation(source)}>
      <FileText aria-hidden="true" />
      {shortLocationLabel(source)}
    </button>
  );
}
