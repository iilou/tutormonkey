import { Button } from "@/components/ui/button";
import { AddDocumentsButton } from "@/features/courses/components/add-documents-button";
import { useDocumentOrder } from "@/features/courses/hooks/use-document-order";
import { useRemoveWithUndo } from "@/features/courses/hooks/use-remove-with-undo";
import { UploadForm } from "@/features/library/components/upload-form";
import type { Course, DocumentMetadata } from "@/types/api";

import { DocumentList } from "./document-list";

type CourseDocumentsProps = {
  course: Course;
  documents: DocumentMetadata[];
  onUploaded: () => void;
};

export function CourseDocuments({ course, documents, onUploaded }: CourseDocumentsProps) {
  const order = useDocumentOrder(course);
  const removal = useRemoveWithUndo(course, order.documentIds);
  const documentsById = new Map(documents.map((document) => [document.id, document]));
  const orderedDocuments = order.documentIds.flatMap((documentId) => documentsById.get(documentId) ?? []);
  const errors = [order.error, removal.error].filter((error) => error !== null);
  const errorMessages = new Set(errors.map((error) => error.message));

  function remove(documentId: string) {
    order.clearError();
    removal.remove(documentId);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-[0.875rem] leading-8 font-semibold">Documents, in reading order</h2>
        <div className="flex flex-wrap items-start gap-2">
          <AddDocumentsButton course={course} />
          <UploadForm label="Upload" variant="pill" size="md" courseId={course.id} onUploaded={onUploaded} />
        </div>
      </div>
      {course.documents.length === 0 && (
        <p className="py-16 text-center text-fg-muted">Add documents from your library, or upload new ones.</p>
      )}
      <DocumentList
        documents={orderedDocuments}
        isRemoving={removal.isRemoving}
        onReorder={order.reorder}
        onRemove={remove}
      />
      {removal.canUndo && (
        <p role="status" className="flex flex-wrap items-center gap-3 px-1 text-fg-secondary">
          Removed from this course. It’s still in your library.
          <Button variant="pill" disabled={removal.isUndoing || removal.isRemoving} onClick={removal.undo}>
            Undo
          </Button>
        </p>
      )}
      {Array.from(errorMessages).map((message) => (
        <p key={message} role="alert" className="px-1 text-danger">
          {message}
        </p>
      ))}
    </div>
  );
}
