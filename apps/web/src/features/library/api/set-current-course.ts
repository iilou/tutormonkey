import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { DocumentMetadata } from "@/types/api";

import { getDocumentQueryOptions } from "./get-document";

type SetCurrentCourseInput = {
  documentId: string;
  courseId: string | null;
};

export function setCurrentCourse({ documentId, courseId }: SetCurrentCourseInput): Promise<void> {
  return api.put(`/documents/${documentId}/current-course`, { course_id: courseId });
}

export function useSetCurrentCourse() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: setCurrentCourse,
    onMutate: async ({ documentId, courseId }) => {
      const queryKey = getDocumentQueryOptions(documentId).queryKey;
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<DocumentMetadata>(queryKey);
      if (previous) {
        queryClient.setQueryData(queryKey, { ...previous, current_course_id: courseId });
      }
      return { previous };
    },
    onError: (_error, { documentId }, context) => {
      if (context?.previous) {
        queryClient.setQueryData(getDocumentQueryOptions(documentId).queryKey, context.previous);
      }
    },
  });
}
