import { useState } from "react";

import type { Course } from "@/types/api";

import { useReorderCourseDocuments } from "../api/reorder-course-documents";
import { arrangeDocuments } from "../utils/arrange-documents";

export function useDocumentOrder(course: Course) {
  const [pendingIds, setPendingIds] = useState<string[] | null>(null);
  const reorderDocuments = useReorderCourseDocuments();
  const savedIds = course.documents.map((document) => document.id);
  const documentIds = arrangeDocuments(course.documents, pendingIds ?? savedIds).map((document) => document.id);

  function reorder(nextIds: string[]) {
    setPendingIds(nextIds);
    reorderDocuments
      .mutateAsync({ courseId: course.id, documentIds: nextIds })
      .catch(() => {})
      .finally(() => setPendingIds((current) => (current === nextIds ? null : current)));
  }

  function clearError() {
    if (reorderDocuments.isError) {
      reorderDocuments.reset();
    }
  }

  return { documentIds, reorder, clearError, error: reorderDocuments.error };
}
