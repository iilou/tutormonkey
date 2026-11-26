"use client";

import { useState, useTransition } from "react";

import { saveAnnotationAction } from "./actions";
import type { Annotation } from "./types";
import { ReaderIcon } from "@/features/reader/reader-icon";

export function SaveAnnotationButton({ documentId, messageId, saved, onSaved }: {
  documentId: string;
  messageId: string;
  saved: boolean;
  onSaved: (annotation: Annotation) => void;
}) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function save() {
    setError("");
    startTransition(async () => {
      try {
        const result = await saveAnnotationAction(documentId, messageId);
        if (result.ok) onSaved(result.data);
        else setError(result.error);
      } catch {
        setError("Couldn’t save the annotation. Try again.");
      }
    });
  }

  return (
    <div className="space-y-1">
      <button type="button" onClick={save} disabled={saved || pending}
        className="button min-h-8 bg-destructive-surface px-2.5 text-xs text-destructive hover:enabled:border-destructive">
        <ReaderIcon name="save-bookmark" />
        {saved ? "Saved as annotation" : pending ? "Saving annotation…" : "Save as annotation"}
      </button>
      {error && !saved && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}
