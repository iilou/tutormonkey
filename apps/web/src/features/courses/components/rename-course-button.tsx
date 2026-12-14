"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import type { Course } from "@/types/api";

import type { CourseNameInput } from "../api/create-course";
import { useRenameCourse } from "../api/rename-course";
import { CourseNameModal } from "./course-name-modal";

export function RenameCourseButton({ course }: { course: Course }) {
  const [isOpen, setIsOpen] = useState(false);
  const renameCourse = useRenameCourse({ mutationConfig: { onSuccess: () => setIsOpen(false) } });

  function openDialog() {
    renameCourse.reset();
    setIsOpen(true);
  }

  function save(data: CourseNameInput) {
    renameCourse.mutate({ courseId: course.id, data });
  }

  return (
    <>
      <IconButton label={`Rename ${course.name}`} size="sm" onClick={openDialog}>
        <Pencil />
      </IconButton>
      {isOpen && (
        <CourseNameModal
          title="Rename course"
          submitLabel="Save"
          defaultName={course.name}
          isPending={renameCourse.isPending}
          errorMessage={renameCourse.error?.message}
          onSubmit={save}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
