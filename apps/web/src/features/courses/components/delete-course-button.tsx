"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/modal";
import type { Course } from "@/types/api";

import { useDeleteCourse } from "../api/delete-course";

export function DeleteCourseButton({ course }: { course: Course }) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const deleteCourse = useDeleteCourse();

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteCourse.mutate(course.id);
  }

  return (
    <div>
      <IconButton
        label={`Delete ${course.name}`}
        size="sm"
        className="hover:text-danger"
        disabled={deleteCourse.isPending}
        onClick={() => setIsConfirmOpen(true)}
      >
        <Trash2 />
      </IconButton>
      {deleteCourse.error && (
        <p role="status" className="mt-2 text-xs text-danger">
          Deletion didn’t finish. Try again.
        </p>
      )}
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete course?"
        message={deleteMessage(course)}
        confirmLabel="Delete"
        isPending={deleteCourse.isPending}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </div>
  );
}

function deleteMessage(course: Course) {
  const removed = `“${course.name}” is removed.`;
  const documentCount = course.documents.length;
  if (documentCount === 0) {
    return removed;
  }
  if (documentCount === 1) {
    return `${removed} Its 1 document stays in your library.`;
  }
  return `${removed} Its ${documentCount} documents stay in your library.`;
}
