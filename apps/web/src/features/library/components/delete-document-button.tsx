"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/modal";

import { useDeleteDocument } from "../api/delete-document";

export function DeleteDocumentButton({ documentId, displayName }: { documentId: string; displayName: string }) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const deleteDocument = useDeleteDocument();

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteDocument.mutate(documentId);
  }

  return (
    <div>
      <IconButton
        label={`Delete ${displayName}`}
        size="sm"
        className="hover:text-danger"
        disabled={deleteDocument.isPending}
        onClick={() => setIsConfirmOpen(true)}
      >
        <Trash2 />
      </IconButton>
      {deleteDocument.error && (
        <p role="status" className="mt-2 text-xs text-danger">
          Deletion didn’t finish. Try again.
        </p>
      )}
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete document?"
        message={`“${displayName}”, its chats and its annotations are removed permanently.`}
        confirmLabel="Delete"
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </div>
  );
}
