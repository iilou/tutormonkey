import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";

import { getCoursesQueryOptions } from "./get-courses";
import { getLibraryDocumentsQueryOptions } from "./get-library-documents";

type RemoveCourseDocumentInput = {
  courseId: string;
  documentId: string;
  confirmEmptied: boolean;
};

export function removeCourseDocument({ courseId, documentId, confirmEmptied }: RemoveCourseDocumentInput): Promise<void> {
  return api.delete(`/courses/${courseId}/documents/${documentId}?confirm_emptied=${confirmEmptied}`);
}

type UseRemoveCourseDocumentOptions = {
  mutationConfig?: MutationConfig<typeof removeCourseDocument>;
};

export function useRemoveCourseDocument({ mutationConfig }: UseRemoveCourseDocumentOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (data, variables, ...args) => {
      const refetchType = variables.confirmEmptied ? "none" : "active";
      queryClient.invalidateQueries({ queryKey: getLibraryDocumentsQueryOptions().queryKey, exact: true, refetchType });
      await queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey, refetchType });
      onSuccess?.(data, variables, ...args);
    },
    ...restConfig,
    mutationFn: removeCourseDocument,
  });
}
