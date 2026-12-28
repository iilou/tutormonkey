import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";

import { getCoursesQueryOptions } from "./get-courses";
import { getLibraryDocumentsQueryOptions } from "./get-library-documents";

type DeleteCourseInput = {
  courseId: string;
  withDocuments: boolean;
};

export function deleteCourse({ courseId, withDocuments }: DeleteCourseInput): Promise<void> {
  return api.delete(`/courses/${courseId}?with_documents=${withDocuments}`);
}

type UseDeleteCourseOptions = {
  mutationConfig?: MutationConfig<typeof deleteCourse>;
};

export function useDeleteCourse({ mutationConfig }: UseDeleteCourseOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      queryClient.invalidateQueries({ queryKey: getLibraryDocumentsQueryOptions().queryKey });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: deleteCourse,
  });
}
