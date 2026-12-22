"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import { NewCourseModal } from "./new-course-modal";

export function NewCourseButton() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button variant="primary" size="lg" onClick={() => setIsOpen(true)}>
        <Plus aria-hidden="true" />
        New course
      </Button>
      {isOpen && <NewCourseModal onClose={() => setIsOpen(false)} />}
    </>
  );
}
