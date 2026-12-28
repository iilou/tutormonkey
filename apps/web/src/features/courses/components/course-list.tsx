"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { paths } from "@/config/paths";
import { sortByName } from "@/utils/sort-by-name";
import { sortCourses } from "@/utils/sort-courses";

import { useCourses } from "../api/get-courses";
import { useCoverUrls } from "../hooks/use-cover-urls";
import { CourseCard } from "./course-card";
import { DeleteCourseButton } from "./delete-course-button";

export function CourseList() {
  const coursesQuery = useCourses();
  const withCovers = useCoverUrls();

  if (coursesQuery.isPending) {
    return (
      <p role="status" className="text-fg-muted">
        Loading courses…
      </p>
    );
  }

  if (coursesQuery.isError) {
    return <LoadError message="Couldn’t load your courses." onRetry={coursesQuery.refetch} />;
  }

  const courses = sortCourses(coursesQuery.data);
  if (courses.length === 0) {
    return <EmptyState title="Make your first course" message="Group documents so chat can answer across them." />;
  }

  let countLabel = `${courses.length} courses`;
  if (courses.length === 1) {
    countLabel = "1 course";
  }

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="font-mono text-xs text-fg-muted tabular-nums">
        {countLabel}
      </p>
      <div role="list" aria-label="Courses" className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
        {courses.map((course) => (
          <CourseCard
            key={course.id}
            name={course.name}
            documents={withCovers(sortByName(course.documents, (document) => document.display_name))}
            href={paths.course.getHref(course.id)}
            action={!course.is_unsorted && <DeleteCourseButton course={course} />}
          />
        ))}
      </div>
    </div>
  );
}
