"use client";

import { Ellipsis } from "lucide-react";
import { type RefObject, useState } from "react";

import { Menu, type MenuItem } from "@/components/ui/menu";
import { ConfirmModal } from "@/components/ui/modal";
import type { DocumentMetadata } from "@/types/api";

import { useCompleteUpload } from "../api/complete-upload";
import { useDeleteDocument } from "../api/delete-document";
import { useRenameDocument } from "../api/rename-document";
import { useRetryIndexing } from "../api/retry-indexing";

const DELETE_FAILED = "Deletion didn’t finish. Try again.";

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

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    onRemovingChange(true);
    deleteDocument.mutate(document.id, { onError: () => onRemovingChange(false) });
  }

  const items: MenuItem[] = [{ label: "Rename", onSelect: onRename }];
  if (previousName) {
    items.push({ label: `Undo rename, back to ${previousName}`, onSelect: undoRename });
  }
  const canReindex = document.index_status === "ready" || document.index_status === "failed";
  if (canReindex) {
    items.push({ label: "Re-index", onSelect: () => retryIndexing.mutate(document.id) });
  }
  if (document.upload_status === "pending") {
    items.push({ label: "Check upload", onSelect: () => completeUpload.mutate(document.id) });
  }
  items.push({ label: "Delete", danger: true, onSelect: () => setIsConfirmOpen(true) });

  let errorMessage = retryIndexing.error?.message ?? completeUpload.error?.message ?? renameDocument.error?.message;
  if (deleteDocument.isError) {
    errorMessage = DELETE_FAILED;
  }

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
          className="aspect-square px-0 opacity-0 group-focus-within/cover:opacity-100 group-hover/cover:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
        />
      </div>
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete document?"
        message={`“${name}”, its chats and its annotations are removed permanently.`}
        confirmLabel="Delete"
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
      {errorMessage && (
        <p role="alert" title={errorMessage} className="truncate text-xs text-danger">
          {errorMessage}
        </p>
      )}
    </>
  );
}
