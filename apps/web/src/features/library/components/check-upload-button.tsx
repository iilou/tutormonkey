"use client";

import { useCompleteUpload } from "../api/complete-upload";

export function CheckUploadButton({ documentId }: { documentId: string }) {
  const completeUpload = useCompleteUpload();

  return (
    <div>
      <button
        type="button"
        disabled={completeUpload.isPending}
        className="button button-secondary"
        onClick={() => completeUpload.mutate(documentId)}
      >
        {completeUpload.isPending ? "Checking…" : "Check upload"}
      </button>
      {completeUpload.error && (
        <p role="status" className="mt-2 text-sm text-destructive">
          {completeUpload.error.message}
        </p>
      )}
    </div>
  );
}
