"use client";

import { useState, useTransition } from "react";

import { completeUploadAction } from "@/features/library/actions";

export function CheckUploadButton({ documentId }: { documentId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        className="button button-secondary"
        onClick={() => startTransition(async () => {
          setError(null);
          try {
            const result = await completeUploadAction(documentId);
            if (!result.ok) {
              setError(result.error);
            }
          } catch {
            setError("Couldn’t verify the upload. Try again.");
          }
        })}
      >
        {pending ? "Checking…" : "Check upload"}
      </button>
      {error && <p role="status" className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
