"use client";

import { EditableText } from "@/components/ui/editable-text";
import type { Course } from "@/types/api";

import { MAX_COURSE_NAME_LENGTH } from "../api/create-course";
import { useUpdateCourse } from "../api/update-course";

const MAX_DESCRIPTION_LENGTH = 500;

export function CourseName({ course }: { course: Course }) {
  const updateCourse = useUpdateCourse({ mutationConfig: { meta: { showsErrorInForm: true } } });

  if (course.is_unsorted) {
    return <h1 className="text-4xl text-fg">{course.name}</h1>;
  }

  return (
    <>
      <h1 className="sr-only">{course.name}</h1>
      <EditableText
        label="Course name"
        size="display"
        value={course.name}
        maxLength={MAX_COURSE_NAME_LENGTH}
        isRequired
        onSave={(name) => updateCourse.mutateAsync({ courseId: course.id, data: { name } })}
      />
    </>
  );
}

export function CourseDescription({ course }: { course: Course }) {
  const updateCourse = useUpdateCourse({ mutationConfig: { meta: { showsErrorInForm: true } } });

  if (course.is_unsorted) {
    return <p className="text-fg-muted">Documents without a course of their own. Add them to one from its page.</p>;
  }

  return (
    <EditableText
      label="Course description"
      placeholder="Add a description"
      value={course.description}
      maxLength={MAX_DESCRIPTION_LENGTH}
      onSave={(description) => updateCourse.mutateAsync({ courseId: course.id, data: { description } })}
    />
  );
}
