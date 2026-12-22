"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { DocumentMetadata } from "@/types/api";

import { DELETE_FAILED, useDeleteDocument } from "../api/delete-document";
import { DeleteDocumentModal } from "./delete-document-modal";

export function DeleteDocumentButton({ document }: { document: DocumentMetadata }) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const deleteDocument = useDeleteDocument();

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteDocument.mutate(document.id);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="ghost" size="md" disabled={deleteDocument.isPending} onClick={() => setIsConfirmOpen(true)}>
        <Trash2 />
        Delete
      </Button>
      {deleteDocument.isError && (
        <p role="alert" className="text-xs text-danger">
          {DELETE_FAILED}
        </p>
      )}
      <DeleteDocumentModal
        document={document}
        open={isConfirmOpen}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </div>
  );
}
