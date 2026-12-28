import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmModal } from "@/components/ui/modal";
import { paths } from "@/config/paths";
import { AddDocumentsButton } from "@/features/courses/components/add-documents-button";
import { useDocumentOrder } from "@/features/courses/hooks/use-document-order";
import { useRemoveWithUndo } from "@/features/courses/hooks/use-remove-with-undo";
import { UploadForm } from "@/features/library/components/upload-form";
import type { Course, DocumentMetadata } from "@/types/api";
import { describeEmptiedCourses } from "@/utils/emptied-courses";

import { DocumentList } from "./document-list";

type CourseDocumentsProps = {
  course: Course;
  documents: DocumentMetadata[];
};

export function CourseDocuments({ course, documents }: CourseDocumentsProps) {
  const router = useRouter();
  const order = useDocumentOrder(course);
  const removal = useRemoveWithUndo(course, order.documentIds, () => router.push(paths.courses.getHref()));
  const documentsById = new Map(documents.map((document) => [document.id, document]));
  const orderedDocuments = order.documentIds.flatMap((documentId) => documentsById.get(documentId) ?? []);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-base leading-8 font-medium tracking-[-0.01em] text-fg">Documents</h2>
        {!course.is_unsorted && (
          <div className="flex flex-wrap items-start gap-2">
            <AddDocumentsButton course={course} />
            <UploadForm label="Upload" variant="secondary" size="md" courseId={course.id} />
          </div>
        )}
      </div>
      {course.documents.length === 0 && (
        <EmptyState
          size="panel"
          headingLevel="h3"
          title="No documents yet"
          message="Add documents from your library, or upload new ones."
        />
      )}
      <DocumentList
        documents={orderedDocuments}
        isRemoving={removal.isRemoving}
        onReorder={order.reorder}
        onRemove={course.is_unsorted ? undefined : removal.remove}
      />
      {removal.canUndo && (
        <p role="status" className="flex flex-wrap items-center gap-3 px-1 text-fg-secondary">
          Moved from this course to Unsorted.
          <Button disabled={removal.isUndoing || removal.isRemoving} onClick={removal.undo}>
            Undo
          </Button>
        </p>
      )}
      <ConfirmModal
        open={removal.isConfirmingLast}
        title="Remove the last document?"
        message={`The document moves to Unsorted. ${describeEmptiedCourses([course])}`}
        confirmLabel="Remove"
        onCancel={removal.cancelLast}
        onConfirm={removal.removeLast}
      />
    </div>
  );
}
