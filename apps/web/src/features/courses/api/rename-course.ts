import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Course } from "@/types/api";

import type { CourseNameInput } from "./create-course";
import { getCoursesQueryOptions } from "./get-courses";

type RenameCourseInput = {
  courseId: string;
  data: CourseNameInput;
};

export function renameCourse({ courseId, data }: RenameCourseInput): Promise<Course> {
  return api.patch(`/courses/${courseId}`, data);
}

type UseRenameCourseOptions = {
  mutationConfig?: MutationConfig<typeof renameCourse>;
};

export function useRenameCourse({ mutationConfig }: UseRenameCourseOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: renameCourse,
  });
}
