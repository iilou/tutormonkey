"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Grid } from "@/components/ui/cell";

import { useCourses } from "../api/get-courses";
import { sortByName } from "../utils/sort-by-name";
import { CourseCell } from "./course-cell";

export function CourseList() {
  const coursesQuery = useCourses();

  if (coursesQuery.isPending) {
    return (
      <p role="status" className="text-fg-muted">
        Loading courses…
      </p>
    );
  }

  if (coursesQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Couldn’t load your courses.</AlertDescription>
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => coursesQuery.refetch()}>
          Try again
        </Button>
      </Alert>
    );
  }

  const courses = sortByName(coursesQuery.data, (course) => course.name);
  let countLabel = `${courses.length} courses`;
  if (courses.length === 1) {
    countLabel = "1 course";
  }

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-xs text-fg-muted tabular-nums">
        {countLabel}
      </p>
      {courses.length === 0 && <p className="border-t border-line pt-4 text-fg-muted">No courses yet.</p>}
      {courses.length > 0 && (
        <Grid role="list" aria-label="Courses" className="grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <CourseCell key={course.id} course={course} />
          ))}
        </Grid>
      )}
    </div>
  );
}
