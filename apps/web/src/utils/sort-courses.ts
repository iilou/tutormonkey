import type { Course } from "@/types/api";
import { sortByName } from "@/utils/sort-by-name";

export function sortCourses(courses: Course[]): Course[] {
  const named = courses.filter((course) => !course.is_unsorted);
  const unsorted = courses.filter((course) => course.is_unsorted);
  return [...sortByName(named, (course) => course.name), ...unsorted];
}
