"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { DocumentMetadata } from "@/types/api";

import { useDeleteDocument } from "../api/delete-document";
import { DeleteDocumentModal } from "./delete-document-modal";

export function DeleteDocumentButton({ document }: { document: DocumentMetadata }) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const deleteDocument = useDeleteDocument();

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteDocument.mutate(document.id);
  }

  return (
    <>
      <Button variant="ghost" size="md" disabled={deleteDocument.isPending} onClick={() => setIsConfirmOpen(true)}>
        <Trash2 />
        Delete
      </Button>
      <DeleteDocumentModal
        document={document}
        open={isConfirmOpen}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </>
  );
}
