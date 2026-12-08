"use client";

import { FileText, Trash2 } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import { chipStyles } from "@/components/ui/chip";
import { CitationLinks } from "@/components/ui/citation-links";
import { ConfirmModal } from "@/components/ui/modal";
import type { Annotation, DocumentLocation } from "@/types/api";
import { showCitationMarkers } from "@/utils/citations";
import { formatDateTime } from "@/utils/format";
import { locationLabel, shortLocationLabel } from "@/utils/locations";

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
        <button type="button" className="underline underline-offset-2" onClick={() => annotationsQuery.refetch()}>
          Retry annotations
        </button>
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
        <ul role="list" aria-label="Saved annotations" className="border-t border-line">
          {annotations.map((annotation) => (
            <AnnotationItem key={annotation.id} annotation={annotation} onGoToLocation={onGoToLocation} />
          ))}
        </ul>
      )}
      {annotations.length === 0 && (
        <div className="border-t border-line pt-4">
          <p className="text-fg">No saved annotations.</p>
          <p className="mt-1 text-fg-muted">Save an assistant response from the Chat tab to keep it with this document.</p>
        </div>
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
  const deleteAnnotation = useDeleteAnnotation();

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteAnnotation.mutate({ documentId: annotation.document_id, annotationId: annotation.id });
  }

  return (
    <li className="flex flex-col gap-3 border-b border-line py-4">
      <div className="flex items-center justify-between gap-2">
        <time dateTime={annotation.created_at} className="text-xs text-fg-muted">
          {formatDateTime(annotation.created_at)}
        </time>
        <IconButton
          label="Delete annotation"
          size="sm"
          className="-mr-1 hover:text-danger"
          disabled={deleteAnnotation.isPending}
          onClick={() => setIsConfirmOpen(true)}
        >
          <Trash2 />
        </IconButton>
      </div>
      <p className="max-w-[65ch] text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-fg">
        {showCitationMarkers(annotation.content)}
      </p>
      {annotation.citations.length > 0 && (
        <CitationLinks citations={annotation.citations} currentDocumentId={annotation.document_id} />
      )}
      {annotation.sources.length > 0 && (
        <ul aria-label="Supplied context" className="flex min-w-0 flex-wrap gap-2">
          {annotation.sources.map((source) => (
            <li key={locationLabel(source)}>
              <button
                type="button"
                className={chipStyles({ tone: "source", size: "md" })}
                onClick={() => onGoToLocation(source)}
              >
                <FileText aria-hidden="true" />
                {shortLocationLabel(source)}
              </button>
            </li>
          ))}
        </ul>
      )}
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
    </li>
  );
}
