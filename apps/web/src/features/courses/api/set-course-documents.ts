import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Course } from "@/types/api";

import { getCoursesQueryOptions } from "./get-courses";
import { getLibraryDocumentsQueryOptions } from "./get-library-documents";

type SetCourseDocumentsInput = {
  courseId: string;
  documentIds: string[];
  confirmEmptied: boolean;
};

export function setCourseDocuments({ courseId, documentIds, confirmEmptied }: SetCourseDocumentsInput): Promise<Course> {
  return api.put(`/courses/${courseId}/documents`, { document_ids: documentIds, confirm_emptied: confirmEmptied });
}

type UseSetCourseDocumentsOptions = {
  mutationConfig?: MutationConfig<typeof setCourseDocuments>;
};

export function useSetCourseDocuments({ mutationConfig }: UseSetCourseDocumentsOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onError: () => {
      queryClient.invalidateQueries({ queryKey: getLibraryDocumentsQueryOptions().queryKey });
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
    },
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: getLibraryDocumentsQueryOptions().queryKey, exact: true });
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: setCourseDocuments,
  });
}
