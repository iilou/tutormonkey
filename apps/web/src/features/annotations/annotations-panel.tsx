"use client";

import { useState, useTransition } from "react";

import { deleteAnnotationAction } from "./actions";
import type { Annotation } from "./types";
import { documentLocationLabel, type NavigateToSource } from "@/lib/document-location";
import { Icon } from "@/components/ui/icon";
import { CitationLinks } from "@/components/ui/citation-links";

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export function AnnotationsPanel({ annotations, onRemove, onNavigate }: {
  annotations: Annotation[];
  onRemove: (id: string) => void;
  onNavigate: NavigateToSource;
}) {
  return (
    <section aria-labelledby="saved-annotations-heading" className="space-y-4">
      <header className="space-y-1">
        <h2 id="saved-annotations-heading" className="text-xl font-semibold">Saved annotations</h2>
        <p className="text-xs text-muted-foreground">
          {annotations.length} saved {annotations.length === 1 ? "response" : "responses"} from this document
        </p>
      </header>
      {annotations.length > 0 ? (
        <ul role="list" aria-label="Saved annotations" className="space-y-3">
          {annotations.map((annotation) => (
            <AnnotationItem key={annotation.id} annotation={annotation} onRemove={onRemove} onNavigate={onNavigate} />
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

function AnnotationItem({ annotation, onRemove, onNavigate }: {
  annotation: Annotation;
  onRemove: (id: string) => void;
  onNavigate: NavigateToSource;
}) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const sources = new Map(annotation.sources.map((source) => [documentLocationLabel(source), source]));

  function remove() {
    if (!window.confirm("Delete this annotation?")) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await deleteAnnotationAction(annotation.id);
        if (result.ok) onRemove(annotation.id);
        else setError(result.error);
      } catch {
        setError("Couldn’t delete the annotation. Try again.");
      }
    });
  }

  return (
    <li className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon name="annotation-bookmark" />
        <time dateTime={annotation.created_at}>{date.format(new Date(annotation.created_at))}</time>
      </div>
      <p className="font-serif text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-wrap">{annotation.content}</p>
      {!!annotation.citations?.length && (
        <CitationLinks citations={annotation.citations} documentId={annotation.document_id} onNavigate={onNavigate} />
      )}
      <div className="flex flex-wrap items-end justify-between gap-2">
        {sources.size > 0 && (
          <ul aria-label="Supplied context" className="flex min-w-0 flex-wrap gap-2">
            {Array.from(sources, ([label, source]) => (
              <li key={label}>
                <button type="button" onClick={() => onNavigate(source)}
                  className="button min-h-8 bg-accent px-2 text-xs text-accent-foreground hover:border-input">
                  <Icon name="context-file" />
                  {label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" aria-label="Delete annotation" title="Delete annotation" onClick={remove}
          disabled={pending} className="button ml-auto size-8 min-h-8 shrink-0 px-0 hover:enabled:bg-destructive-surface">
          <Icon name="trash" />
        </button>
      </div>
      {pending && <p role="status" className="text-xs text-muted-foreground">Deleting annotation…</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </li>
  );
}
