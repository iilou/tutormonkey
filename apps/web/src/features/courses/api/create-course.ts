import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Course } from "@/types/api";

import { getCoursesQueryOptions } from "./get-courses";
import { getLibraryDocumentsQueryOptions } from "./get-library-documents";

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export const MAX_COURSE_NAME_LENGTH = 100;

export const courseNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(MAX_COURSE_NAME_LENGTH, `Use at most ${MAX_COURSE_NAME_LENGTH} characters.`)
    .refine((name) => !CONTROL_CHARACTERS.test(name), "Remove line breaks and tabs."),
});

export type CourseNameInput = z.infer<typeof courseNameSchema>;

type CreateCourseInput = {
  name: string;
  documentIds: string[];
  confirmEmptied: boolean;
};

export function createCourse({ name, documentIds, confirmEmptied }: CreateCourseInput): Promise<Course> {
  return api.post("/courses", { name, document_ids: documentIds, confirm_emptied: confirmEmptied });
}

type UseCreateCourseOptions = {
  mutationConfig?: MutationConfig<typeof createCourse>;
};

export function useCreateCourse({ mutationConfig }: UseCreateCourseOptions = {}) {
  const queryClient = useQueryClient();
  const { onSettled, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSettled: (...args) => {
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      queryClient.invalidateQueries({ queryKey: getLibraryDocumentsQueryOptions().queryKey, exact: true });
      onSettled?.(...args);
    },
    ...restConfig,
    mutationFn: createCourse,
  });
}
