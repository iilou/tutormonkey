"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Modal } from "@/components/ui/modal";
import type { Course } from "@/types/api";

import { useSetCourseDocuments } from "../api/set-course-documents";
import { useReadableDocuments } from "../hooks/use-readable-documents";
import { DocumentChoices } from "./document-choices";

type CourseDocumentsPickerProps = {
  course: Course;
  onClose: () => void;
};

export function CourseDocumentsPicker({ course, onClose }: CourseDocumentsPickerProps) {
  const { readableDocuments } = useReadableDocuments();
  const [choices, setChoices] = useState(() => new Map<string, boolean>());
  const setCourseDocuments = useSetCourseDocuments({ mutationConfig: { onSuccess: onClose, meta: { showsErrorInForm: true } } });

  const readableIds = new Set(readableDocuments.map((document) => document.id));
  const originalIds = course.documents.map((document) => document.id).filter((documentId) => readableIds.has(documentId));
  const candidateIds = new Set([...originalIds, ...choices.keys()]);
  const selectedIds = Array.from(candidateIds).filter((documentId) => readableIds.has(documentId) && isSelected(documentId));
  const hasChanges = !isSameSelection(selectedIds, originalIds);
  const canSave = hasChanges && !setCourseDocuments.isPending;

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
    setCourseDocuments.mutate({ courseId: course.id, documentIds: selectedIds });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${course.name} documents`}
      footer={
        <>
          <p className="mr-auto self-center text-xs text-fg-muted tabular-nums">{selectedIds.length} selected</p>
          <Button variant="pill" disabled={setCourseDocuments.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!canSave} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <DocumentChoices courseId={course.id} isSelected={isSelected} onToggle={toggle} />
        <FormError message={setCourseDocuments.error?.message} />
      </div>
    </Modal>
  );
}

function isSameSelection(selectedIds: string[], originalIds: string[]) {
  const isSameSize = selectedIds.length === originalIds.length;
  return isSameSize && originalIds.every((documentId) => selectedIds.includes(documentId));
}
