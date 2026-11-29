"use client";

import { CitationLinks } from "@/components/ui/citation-links";
import { Icon } from "@/components/ui/icon";
import type { Annotation, DocumentLocation } from "@/types/api";
import { showCitationMarkers } from "@/utils/citations";
import { formatDateTime } from "@/utils/format";
import { locationLabel } from "@/utils/locations";

import { useAnnotations } from "../api/get-annotations";
import { useDeleteAnnotation } from "../api/delete-annotation";

type AnnotationsListProps = {
  documentId: string;
  onGoToLocation: (location: DocumentLocation) => void;
};

export function AnnotationsList({ documentId, onGoToLocation }: AnnotationsListProps) {
  const annotationsQuery = useAnnotations({ documentId });

  if (annotationsQuery.isPending) {
    return <p role="status">Loading annotations…</p>;
  }

  if (annotationsQuery.isError) {
    return (
      <p role="alert">
        Couldn’t load annotations.{" "}
        <button type="button" className="underline" onClick={() => annotationsQuery.refetch()}>
          Retry annotations
        </button>
      </p>
    );
  }

  const annotations = annotationsQuery.data;

  return (
    <section aria-labelledby="saved-annotations-heading" className="space-y-4">
      <header className="space-y-1">
        <h2 id="saved-annotations-heading" className="text-xl font-semibold">
          Saved annotations
        </h2>
        <p className="text-xs text-muted-foreground">
          {annotations.length} saved {annotations.length === 1 ? "response" : "responses"} from this document
        </p>
      </header>
      {annotations.length > 0 ? (
        <ul role="list" aria-label="Saved annotations" className="space-y-3">
          {annotations.map((annotation) => (
            <AnnotationItem key={annotation.id} annotation={annotation} onGoToLocation={onGoToLocation} />
          ))}
        </ul>
      ) : (
        <div className="flex items-start gap-2 rounded-lg bg-muted p-3 text-muted-foreground">
          <Icon name="annotation-bookmark" />
          <div className="space-y-1">
            <p className="font-serif text-foreground">No saved annotations.</p>
            <p className="text-xs">Save an assistant response from the Chat tab to keep it with this document.</p>
          </div>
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
  const deleteAnnotation = useDeleteAnnotation();

  function confirmAndDelete() {
    const confirmed = window.confirm("Delete this annotation?");
    if (confirmed) {
      deleteAnnotation.mutate({ documentId: annotation.document_id, annotationId: annotation.id });
    }
  }

  return (
    <li className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon name="annotation-bookmark" />
        <time dateTime={annotation.created_at}>{formatDateTime(annotation.created_at)}</time>
      </div>
      <p className="font-serif text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-wrap">
        {showCitationMarkers(annotation.content)}
      </p>
      {annotation.citations.length > 0 && (
        <CitationLinks
          citations={annotation.citations}
          currentDocumentId={annotation.document_id}
          onGoToLocation={onGoToLocation}
        />
      )}
      <div className="flex flex-wrap items-end justify-between gap-2">
        {annotation.sources.length > 0 && (
          <ul aria-label="Supplied context" className="flex min-w-0 flex-wrap gap-2">
            {annotation.sources.map((source) => (
              <li key={locationLabel(source)}>
                <button
                  type="button"
                  onClick={() => onGoToLocation(source)}
                  className="button min-h-8 bg-accent px-2 text-xs text-accent-foreground hover:border-input"
                >
                  <Icon name="context-file" />
                  {locationLabel(source)}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          aria-label="Delete annotation"
          title="Delete annotation"
          onClick={confirmAndDelete}
          disabled={deleteAnnotation.isPending}
          className="button ml-auto size-8 min-h-8 shrink-0 px-0 hover:enabled:bg-destructive-surface"
        >
          <Icon name="trash" />
        </button>
      </div>
      {deleteAnnotation.error && (
        <p role="alert" className="text-destructive">
          {deleteAnnotation.error.message}
        </p>
      )}
    </li>
  );
}
