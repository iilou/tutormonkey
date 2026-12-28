import { ConfirmModal } from "@/components/ui/modal";
import type { DocumentMetadata } from "@/types/api";
import { describeEmptiedCourses, findEmptiedCourses } from "@/utils/emptied-courses";

import { useCourses } from "../api/get-courses";
import { useDocuments } from "../api/get-documents";

type DeleteDocumentModalProps = {
  document: DocumentMetadata;
  open: boolean;
  onCancel: () => void;
  onConfirm: (confirmEmptied: boolean) => void;
};

export function DeleteDocumentModal({ document, open, onCancel, onConfirm }: DeleteDocumentModalProps) {
  const queryConfig = { enabled: open };
  const documentsQuery = useDocuments({ queryConfig });
  const coursesQuery = useCourses({ queryConfig });
  const emptied = findEmptiedCourses({
    documents: documentsQuery.data ?? [],
    courses: coursesQuery.data ?? [],
    leavingIds: [document.id],
  });
  const removed = `“${document.display_name}” and its notes are deleted permanently. Its chats stay.`;
  const message = [removed, describeEmptiedCourses(emptied)].filter(Boolean).join(" ");

  return (
    <ConfirmModal
      open={open}
      title="Delete document?"
      message={message}
      confirmLabel="Delete"
      isPending={coursesQuery.isPending}
      onCancel={onCancel}
      onConfirm={() => onConfirm(emptied.length > 0)}
    />
  );
}
