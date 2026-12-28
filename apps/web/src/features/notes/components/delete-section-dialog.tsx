import { ConfirmModal } from "@/components/ui/modal";

import { findBranch, findRow, type OutlineRow } from "../utils/outline";

type DeleteSectionDialogProps = {
  rows: OutlineRow[];
  noteId: string;
  onDelete: () => void;
  onClose: () => void;
};

export function DeleteSectionDialog({ rows, noteId, onDelete, onClose }: DeleteSectionDialogProps) {
  const title = findRow(rows, noteId)?.note.title ?? "";
  const insideCount = findBranch(rows, noteId).length - 1;
  let message = `“${title}” is deleted permanently.`;
  if (insideCount === 1) {
    message = `“${title}” and the section inside it are deleted permanently.`;
  } else if (insideCount > 1) {
    message = `“${title}” and the ${insideCount} sections inside it are deleted permanently.`;
  }

  return (
    <ConfirmModal
      open
      title="Delete section?"
      message={message}
      confirmLabel="Delete"
      onCancel={onClose}
      onConfirm={() => {
        onClose();
        onDelete();
      }}
    />
  );
}
