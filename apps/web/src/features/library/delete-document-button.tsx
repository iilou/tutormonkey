"use client";

import { useState, useTransition } from "react";

import { deleteDocumentAction } from "@/features/library/actions";

export function DeleteDocumentButton({
  documentId, title, retry = false,
}: {
  documentId: string;
  title: string;
  retry?: boolean;
}) {
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const action = retry ? "Retry deletion" : "Delete";

  return (
    <div>
      <button
        type="button"
        aria-label={`${action} ${title}`}
        className="rounded-md border px-2 py-1 text-sm text-destructive disabled:opacity-60"
        disabled={pending}
        onClick={() => {
          if (!retry && !window.confirm(`Delete “${title}” permanently?`)) {
            return;
          }
          startTransition(async () => {
            setError(false);
            try {
              const result = await deleteDocumentAction(documentId);
              setError(!result.ok);
            } catch {
              setError(true);
            }
          });
        }}
      >
        {pending ? "Deleting…" : action}
      </button>
      {error && <p role="status" className="mt-2 text-sm text-destructive">Deletion didn’t finish. Try again.</p>}
    </div>
  );
}
