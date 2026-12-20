"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";

import { useCourses } from "../api/get-courses";
import { sortByName } from "@/utils/sort-by-name";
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
      <p role="status" className="font-mono text-xs text-fg-muted tabular-nums">
        {countLabel}
      </p>
      {courses.length === 0 && <EmptyCourses />}
      {courses.length > 0 && (
        <div role="list" aria-label="Courses" className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
          {courses.map((course, index) => (
            <CourseCell key={course.id} course={course} index={index} />
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyCourses() {
  return (
    <Surface as="section" variant="paper" padding="xl" className="flex flex-col items-start gap-2">
      <h2 className="font-display text-xl font-light tracking-[-0.02em]">Make your first course</h2>
      <p className="text-fg-muted">Group documents so chat can answer across them.</p>
    </Surface>
  );
}
