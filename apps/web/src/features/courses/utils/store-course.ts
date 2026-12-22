import type { QueryClient } from "@tanstack/react-query";

import type { Course } from "@/types/api";

import { getCoursesQueryOptions } from "../api/get-courses";

export function storeCourse(queryClient: QueryClient, savedCourse: Course) {
  const { queryKey } = getCoursesQueryOptions();
  queryClient.setQueryData(queryKey, (courses) =>
    courses?.map((course) => {
      if (course.id === savedCourse.id) {
        return savedCourse;
      }
      return course;
    }),
  );
  return queryClient.invalidateQueries({ queryKey });
}
