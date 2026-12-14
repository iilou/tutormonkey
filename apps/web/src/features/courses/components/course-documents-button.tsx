"use client";

import { FolderPlus } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import type { Course } from "@/types/api";

import { CourseDocumentsPicker } from "./course-documents-picker";

export function CourseDocumentsButton({ course }: { course: Course }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <IconButton label={`Edit documents in ${course.name}`} size="sm" onClick={() => setIsOpen(true)}>
        <FolderPlus />
      </IconButton>
      {isOpen && <CourseDocumentsPicker course={course} onClose={() => setIsOpen(false)} />}
    </>
  );
}
