import { useState } from "react";

import type { Course } from "@/types/api";

import { useRemoveCourseDocument } from "../api/remove-course-document";
import { useSetCourseDocuments } from "../api/set-course-documents";

type RemovedDocument = {
  documentId: string;
  position: number;
};

export function useRemoveWithUndo(course: Course, documentIds: string[]) {
  const [removed, setRemoved] = useState<RemovedDocument | null>(null);
  const removeDocument = useRemoveCourseDocument();
  const setDocuments = useSetCourseDocuments({ mutationConfig: { onSuccess: () => setRemoved(null) } });

  function remove(documentId: string) {
    const position = documentIds.indexOf(documentId);
    setDocuments.reset();
    removeDocument.mutate(
      { courseId: course.id, documentId },
      { onSuccess: () => setRemoved({ documentId, position }) },
    );
  }

  function undo() {
    if (!removed) {
      return;
    }
    const restoredIds = documentIds.toSpliced(removed.position, 0, removed.documentId);
    setDocuments.mutate({ courseId: course.id, documentIds: restoredIds });
  }

  return {
    remove,
    undo,
    canUndo: removed !== null,
    isRemoving: removeDocument.isPending,
    isUndoing: setDocuments.isPending,
    error: removeDocument.error ?? setDocuments.error,
  };
}
