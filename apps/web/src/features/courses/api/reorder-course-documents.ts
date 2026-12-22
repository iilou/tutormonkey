import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Course } from "@/types/api";

import { storeCourse } from "../utils/store-course";
import { getCoursesQueryOptions } from "./get-courses";

type ReorderCourseDocumentsInput = {
  courseId: string;
  documentIds: string[];
};

export function reorderCourseDocuments({ courseId, documentIds }: ReorderCourseDocumentsInput): Promise<Course> {
  return api.put(`/courses/${courseId}/documents/order`, { document_ids: documentIds });
}

type UseReorderCourseDocumentsOptions = {
  mutationConfig?: MutationConfig<typeof reorderCourseDocuments>;
};

export function useReorderCourseDocuments({ mutationConfig }: UseReorderCourseDocumentsOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, onError, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    scope: { id: "course-document-order" },
    onSuccess: (course, ...args) => {
      void storeCourse(queryClient, course);
      onSuccess?.(course, ...args);
    },
    onError: (...args) => {
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      onError?.(...args);
    },
    ...restConfig,
    mutationFn: reorderCourseDocuments,
  });
}
