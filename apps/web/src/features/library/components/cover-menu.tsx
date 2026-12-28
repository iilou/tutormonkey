"use client";

import { Ellipsis } from "lucide-react";
import { type RefObject, useState } from "react";

import { Menu, type MenuItem } from "@/components/ui/menu";
import type { DocumentMetadata } from "@/types/api";

import { useCompleteUpload } from "../api/complete-upload";
import { useDeleteDocument } from "../api/delete-document";
import { useRenameDocument } from "../api/rename-document";
import { useRetryIndexing } from "../api/retry-indexing";
import { DeleteDocumentModal } from "./delete-document-modal";

type CoverMenuProps = {
  document: DocumentMetadata;
  contextAreaRef: RefObject<HTMLElement | null>;
  isRenaming: boolean;
  onRename: () => void;
  previousName: string | null;
  onUndone: () => void;
  onRemovingChange: (isRemoving: boolean) => void;
};

export function CoverMenu({
  document,
  contextAreaRef,
  isRenaming,
  onRename,
  previousName,
  onUndone,
  onRemovingChange,
}: CoverMenuProps) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const retryIndexing = useRetryIndexing();
  const completeUpload = useCompleteUpload();
  const deleteDocument = useDeleteDocument();
  const renameDocument = useRenameDocument();
  const name = document.display_name;

  function undoRename() {
    const isBlocked = !previousName || renameDocument.isPending;
    if (isBlocked) {
      return;
    }
    const data = { display_name: previousName };
    renameDocument.mutate({ documentId: document.id, data }, { onSuccess: onUndone });
  }

  function deleteConfirmed(confirmEmptied: boolean) {
    setIsConfirmOpen(false);
    onRemovingChange(true);
    deleteDocument.mutate({ documentId: document.id, confirmEmptied }, { onError: () => onRemovingChange(false) });
  }

  const items: MenuItem[] = [{ label: "Rename", onSelect: onRename }];
  if (previousName) {
    items.push({ label: `Undo rename, back to ${previousName}`, onSelect: undoRename });
  }
  const canReindex = document.index_status === "ready" || document.index_status === "failed";
  if (canReindex) {
    items.push({ label: "Reindex", onSelect: () => retryIndexing.mutate(document.id) });
  }
  if (document.upload_status === "pending") {
    items.push({ label: "Check upload", onSelect: () => completeUpload.mutate(document.id) });
  }
  items.push({ label: "Delete", danger: true, onSelect: () => setIsConfirmOpen(true) });

  return (
    <>
      <div className="absolute top-2 right-2 z-10">
        <Menu
          trigger={<Ellipsis />}
          triggerLabel={`Actions for ${name}`}
          items={items}
          align="end"
          variant="raised"
          contextAreaRef={contextAreaRef}
          isContextMenuDisabled={isRenaming}
          className="aspect-square bg-popover px-0 text-fg shadow-floating hover:bg-surface-elevated opacity-0 group-focus-within/cover:opacity-100 group-hover/cover:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
        />
      </div>
      <DeleteDocumentModal
        document={document}
        open={isConfirmOpen}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </>
  );
}
