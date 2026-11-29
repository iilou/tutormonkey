"use client";

import { Button } from "@/components/ui/button";

import { useCompleteUpload } from "../api/complete-upload";

export function CheckUploadButton({ documentId }: { documentId: string }) {
  const completeUpload = useCompleteUpload();
  let label = "Check upload";
  if (completeUpload.isPending) {
    label = "Checking…";
  }

  return (
    <div>
      <Button
        variant="secondary"
        size="sm"
        disabled={completeUpload.isPending}
        onClick={() => completeUpload.mutate(documentId)}
      >
        {label}
      </Button>
      {completeUpload.error && (
        <p role="status" className="mt-2 text-xs text-danger">
          {completeUpload.error.message}
        </p>
      )}
    </div>
  );
}
