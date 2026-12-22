import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";

import { getCoursesQueryOptions } from "./get-courses";
import { getLibraryDocumentsQueryOptions } from "./get-library-documents";

type RemoveCourseDocumentInput = {
  courseId: string;
  documentId: string;
};

export function removeCourseDocument({ courseId, documentId }: RemoveCourseDocumentInput): Promise<void> {
  return api.delete(`/courses/${courseId}/documents/${documentId}`);
}

type UseRemoveCourseDocumentOptions = {
  mutationConfig?: MutationConfig<typeof removeCourseDocument>;
};

export function useRemoveCourseDocument({ mutationConfig }: UseRemoveCourseDocumentOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (...args) => {
      queryClient.invalidateQueries({ queryKey: getLibraryDocumentsQueryOptions().queryKey, exact: true });
      await queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: removeCourseDocument,
  });
}
