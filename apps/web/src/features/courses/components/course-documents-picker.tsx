"use client";

import { useState } from "react";

import { FormActions } from "@/components/ui/form-actions";
import { FormError } from "@/components/ui/form-error";
import { Modal } from "@/components/ui/modal";
import type { Course } from "@/types/api";
import { findEmptiedCourses } from "@/utils/emptied-courses";

import { useCourses } from "../api/get-courses";
import { useSetCourseDocuments } from "../api/set-course-documents";
import { useReadableDocuments } from "../hooks/use-readable-documents";
import { DocumentChoices } from "./document-choices";
import { EmptiedCoursesWarning } from "./emptied-courses-warning";

type CourseDocumentsPickerProps = {
  course: Course;
  onClose: () => void;
};

export function CourseDocumentsPicker({ course, onClose }: CourseDocumentsPickerProps) {
  const { documentsQuery, readableDocuments } = useReadableDocuments();
  const coursesQuery = useCourses();
  const [choices, setChoices] = useState(() => new Map<string, boolean>());
  const setCourseDocuments = useSetCourseDocuments({ mutationConfig: { onSuccess: onClose, meta: { showsErrorInForm: true } } });

  const readableIds = new Set(readableDocuments.map((document) => document.id));
  const originalIds = course.documents.map((document) => document.id).filter((documentId) => readableIds.has(documentId));
  const candidateIds = new Set([...originalIds, ...choices.keys()]);
  const selectedIds = Array.from(candidateIds).filter((documentId) => readableIds.has(documentId) && isSelected(documentId));
  const hasChanges = !isSameSelection(selectedIds, originalIds);
  const sendsToUnsorted = originalIds.some((documentId) => !selectedIds.includes(documentId));
  const emptied = findEmptiedCourses({
    documents: documentsQuery.data ?? [],
    courses: (coursesQuery.data ?? []).filter((candidate) => !(candidate.is_unsorted && sendsToUnsorted)),
    leavingIds: selectedIds,
    targetCourseId: course.id,
  });
  const canSave = hasChanges && selectedIds.length > 0 && !coursesQuery.isPending && !setCourseDocuments.isPending;

  function toggle(documentId: string) {
    const next = new Map(choices);
    next.delete(documentId);
    next.set(documentId, !isSelected(documentId));
    setChoices(next);
  }

  function isSelected(documentId: string) {
    return choices.get(documentId) ?? originalIds.includes(documentId);
  }

  function save() {
    setCourseDocuments.mutate({ courseId: course.id, documentIds: selectedIds, confirmEmptied: emptied.length > 0 });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${course.name} documents`}
      footer={
        <FormActions
          note={`${selectedIds.length} selected`}
          submitLabel="Save"
          isSubmitDisabled={!canSave}
          isCancelDisabled={setCourseDocuments.isPending}
          onSubmit={save}
          onCancel={onClose}
        />
      }
    >
      <div className="flex flex-col gap-2">
        <DocumentChoices courseId={course.id} isSelected={isSelected} onToggle={toggle} />
        <EmptiedCoursesWarning emptied={emptied} />
        <FormError message={setCourseDocuments.error?.message} />
      </div>
    </Modal>
  );
}

function isSameSelection(selectedIds: string[], originalIds: string[]) {
  const isSameSize = selectedIds.length === originalIds.length;
  return isSameSize && originalIds.every((documentId) => selectedIds.includes(documentId));
}
