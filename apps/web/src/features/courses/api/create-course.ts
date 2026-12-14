import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Course } from "@/types/api";

import { getCoursesQueryOptions } from "./get-courses";

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export const courseNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(100, "Use at most 100 characters.")
    .refine((name) => !CONTROL_CHARACTERS.test(name), "Remove line breaks and tabs."),
});

export type CourseNameInput = z.infer<typeof courseNameSchema>;

export function createCourse(data: CourseNameInput): Promise<Course> {
  return api.post("/courses", data);
}

type UseCreateCourseOptions = {
  mutationConfig?: MutationConfig<typeof createCourse>;
};

export function useCreateCourse({ mutationConfig }: UseCreateCourseOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: createCourse,
  });
}
