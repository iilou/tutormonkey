import { useState } from "react";

import type { Course } from "@/types/api";
import { findEmptiedCourses } from "@/utils/emptied-courses";

import { useLibraryDocuments } from "../api/get-library-documents";
import { useRemoveCourseDocument } from "../api/remove-course-document";
import { useSetCourseDocuments } from "../api/set-course-documents";

type RemovedDocument = {
  documentId: string;
  position: number;
};

export function useRemoveWithUndo(course: Course, documentIds: string[], onCourseDeleted: () => void) {
  const [removed, setRemoved] = useState<RemovedDocument | null>(null);
  const [lastDocumentId, setLastDocumentId] = useState<string | null>(null);
  const documentsQuery = useLibraryDocuments();
  const removeDocument = useRemoveCourseDocument();
  const setDocuments = useSetCourseDocuments({ mutationConfig: { onSuccess: () => setRemoved(null) } });

  function remove(documentId: string) {
    const documents = documentsQuery.data ?? [];
    const emptied = findEmptiedCourses({ documents, courses: [course], leavingIds: [documentId] });
    if (emptied.length > 0) {
      setLastDocumentId(documentId);
      return;
    }
    const position = documentIds.indexOf(documentId);
    removeDocument.mutate(
      { courseId: course.id, documentId, confirmEmptied: false },
      { onSuccess: () => setRemoved({ documentId, position }) },
    );
  }

  function removeLast() {
    if (!lastDocumentId) {
      return;
    }
    setLastDocumentId(null);
    removeDocument
      .mutateAsync({ courseId: course.id, documentId: lastDocumentId, confirmEmptied: true })
      .then(onCourseDeleted, () => {});
  }

  function undo() {
    if (!removed) {
      return;
    }
    const restoredIds = documentIds.toSpliced(removed.position, 0, removed.documentId);
    setDocuments.mutate({ courseId: course.id, documentIds: restoredIds, confirmEmptied: false });
  }

  return {
    remove,
    undo,
    canUndo: removed !== null,
    isRemoving: removeDocument.isPending,
    isUndoing: setDocuments.isPending,
    isConfirmingLast: lastDocumentId !== null,
    removeLast,
    cancelLast: () => setLastDocumentId(null),
  };
}
