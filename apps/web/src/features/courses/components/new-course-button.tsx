"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import { type CourseNameInput, useCreateCourse } from "../api/create-course";
import { CourseNameModal } from "./course-name-modal";

export function NewCourseButton() {
  const [isOpen, setIsOpen] = useState(false);
  const createCourse = useCreateCourse({ mutationConfig: { onSuccess: () => setIsOpen(false) } });

  function openDialog() {
    createCourse.reset();
    setIsOpen(true);
  }

  function create(data: CourseNameInput) {
    createCourse.mutate(data);
  }

  return (
    <>
      <Button variant="primary" size="lg" onClick={openDialog}>
        <Plus aria-hidden="true" />
        New course
      </Button>
      {isOpen && (
        <CourseNameModal
          title="New course"
          submitLabel="Create"
          defaultName=""
          isPending={createCourse.isPending}
          errorMessage={createCourse.error?.message}
          onSubmit={create}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
