"use client";

import { Library } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { Course } from "@/types/api";

import { CourseDocumentsPicker } from "./course-documents-picker";

export function AddDocumentsButton({ course }: { course: Course }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button variant="pill" onClick={() => setIsOpen(true)}>
        <Library />
        Add from library
      </Button>
      {isOpen && <CourseDocumentsPicker course={course} onClose={() => setIsOpen(false)} />}
    </>
  );
}
