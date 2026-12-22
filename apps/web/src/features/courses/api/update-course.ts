import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Course } from "@/types/api";

import { storeCourse } from "../utils/store-course";

type UpdateCourseInput = {
  courseId: string;
  data: {
    name?: string;
    description?: string;
  };
};

export function updateCourse({ courseId, data }: UpdateCourseInput): Promise<Course> {
  return api.patch(`/courses/${courseId}`, data);
}

type UseUpdateCourseOptions = {
  mutationConfig?: MutationConfig<typeof updateCourse>;
};

export function useUpdateCourse({ mutationConfig }: UseUpdateCourseOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (course, ...args) => {
      void storeCourse(queryClient, course);
      onSuccess?.(course, ...args);
    },
    ...restConfig,
    mutationFn: updateCourse,
  });
}
