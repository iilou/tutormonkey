"use client";

import { useDeleteDocument } from "../api/delete-document";

export function DeleteDocumentButton({ documentId, title }: { documentId: string; title: string }) {
  const deleteDocument = useDeleteDocument();

  function confirmAndDelete() {
    const confirmed = window.confirm(`Delete “${title}” permanently?`);
    if (confirmed) {
      deleteDocument.mutate(documentId);
    }
  }

  return (
    <div>
      <button
        type="button"
        aria-label={`Delete ${title}`}
        className="button button-secondary text-destructive"
        disabled={deleteDocument.isPending}
        onClick={confirmAndDelete}
      >
        {deleteDocument.isPending ? "Deleting…" : "Delete"}
      </button>
      {deleteDocument.error && (
        <p role="status" className="mt-2 text-sm text-destructive">
          Deletion didn’t finish. Try again.
        </p>
      )}
    </div>
  );
}
