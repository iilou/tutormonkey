"use client";

import { useState, useTransition } from "react";

import { deleteAnnotationAction } from "./actions";
import type { Annotation } from "./types";
import { readerLocationLabel, type ReaderLocation } from "@/features/reader/reader-context";

export function AnnotationsPanel({ annotations, onRemove, onNavigate }: {
  annotations: Annotation[];
  onRemove: (id: string) => void;
  onNavigate: (source: ReaderLocation) => void;
}) {
  if (annotations.length === 0) return <p>No saved annotations.</p>;

  return (
    <ul aria-label="Saved annotations" className="max-h-[65dvh] space-y-2 overflow-auto">
      {annotations.map((annotation) => (
        <AnnotationItem key={annotation.id} annotation={annotation} onRemove={onRemove} onNavigate={onNavigate} />
      ))}
    </ul>
  );
}

function AnnotationItem({ annotation, onRemove, onNavigate }: {
  annotation: Annotation;
  onRemove: (id: string) => void;
  onNavigate: (source: ReaderLocation) => void;
}) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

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
    <li className="space-y-2 rounded-md border bg-background p-2">
      <p className="wrap-anywhere whitespace-pre-wrap">{annotation.content}</p>
      {annotation.sources.length > 0 && (
        <div className="space-y-1">
          <p className="font-medium">Supplied context</p>
          <ul className="flex flex-wrap gap-2">
            {annotation.sources.map((source) => {
              const label = readerLocationLabel(source);
              return (
                <li key={label}>
                  <button type="button" onClick={() => onNavigate(source)} className="rounded px-1 underline">
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <button type="button" className="rounded-md border px-2 py-1 text-destructive disabled:opacity-60"
        onClick={remove} disabled={pending}>
        {pending ? "Deleting annotation…" : "Delete annotation"}
      </button>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </li>
  );
}
