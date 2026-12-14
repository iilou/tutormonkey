import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Course } from "@/types/api";

export function getCourses(): Promise<Course[]> {
  return api.get("/courses");
}

export function getCoursesQueryOptions() {
  return queryOptions({
    queryKey: ["courses"],
    queryFn: getCourses,
    staleTime: 0,
  });
}

type UseCoursesOptions = {
  queryConfig?: QueryConfig<typeof getCoursesQueryOptions>;
};

export function useCourses({ queryConfig }: UseCoursesOptions = {}) {
  return useQuery({ ...getCoursesQueryOptions(), ...queryConfig });
}
