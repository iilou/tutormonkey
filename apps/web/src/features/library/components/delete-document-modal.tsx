import { ConfirmModal } from "@/components/ui/modal";
import type { DocumentMetadata } from "@/types/api";

type DeleteDocumentModalProps = {
  document: DocumentMetadata;
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteDocumentModal({ document, open, onCancel, onConfirm }: DeleteDocumentModalProps) {
  return (
    <ConfirmModal
      open={open}
      title="Delete document?"
      message={`“${document.display_name}”, its chats and its annotations are removed permanently.`}
      confirmLabel="Delete"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
