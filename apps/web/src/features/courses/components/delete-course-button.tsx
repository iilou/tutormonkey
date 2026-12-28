"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/modal";
import { RadioGroup } from "@/components/ui/radio-group";
import type { Course } from "@/types/api";
import { countNotes } from "@/utils/emptied-courses";

import { useDeleteCourse } from "../api/delete-course";
import { useLibraryDocuments } from "../api/get-library-documents";

type DeleteChoice = "keep" | "delete";

export function DeleteCourseButton({ course }: { course: Course }) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [choice, setChoice] = useState<DeleteChoice>("keep");
  const documentsQuery = useLibraryDocuments();
  const deleteCourse = useDeleteCourse();
  const members = documentsQuery.data?.filter((document) => document.course_id === course.id) ?? course.documents;

  function openConfirm() {
    setChoice("keep");
    setIsConfirmOpen(true);
  }

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteCourse.mutate({ courseId: course.id, withDocuments: choice === "delete" });
  }

  return (
    <div>
      <IconButton
        label={`Delete ${course.name}`}
        size="sm"
        className="hover:text-danger"
        disabled={deleteCourse.isPending}
        onClick={openConfirm}
      >
        <Trash2 />
      </IconButton>
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete course?"
        message={
          <div className="flex flex-col gap-3">
            <p>{describeDeletion(course)}</p>
            <RadioGroup
              label="What happens to its documents"
              options={describeChoices(members.length)}
              value={choice}
              onChange={(id) => setChoice(id === "delete" ? "delete" : "keep")}
            />
          </div>
        }
        confirmLabel="Delete"
        isPending={deleteCourse.isPending}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </div>
  );
}

function describeDeletion(course: Course) {
  if (course.note_count === 0) {
    return `“${course.name}” is deleted permanently.`;
  }
  return `“${course.name}” and its ${countNotes(course)} are deleted permanently.`;
}

function describeChoices(documentCount: number) {
  let documents = `${documentCount} documents`;
  if (documentCount === 1) {
    documents = "1 document";
  }
  return [
    { id: "keep", label: `Move its ${documents} to Unsorted` },
    { id: "delete", label: `Delete its ${documents} too` },
  ];
}
