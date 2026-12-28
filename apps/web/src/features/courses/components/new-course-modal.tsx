"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { FormActions } from "@/components/ui/form-actions";
import { FormError } from "@/components/ui/form-error";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { findEmptiedCourses } from "@/utils/emptied-courses";

import { type CourseNameInput, courseNameSchema, useCreateCourse } from "../api/create-course";
import { useCourses } from "../api/get-courses";
import { useReadableDocuments } from "../hooks/use-readable-documents";
import { DocumentChoices } from "./document-choices";
import { EmptiedCoursesWarning } from "./emptied-courses-warning";

export function NewCourseModal({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const inputId = useId();
  const { documentsQuery, readableDocuments } = useReadableDocuments();
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  const coursesQuery = useCourses();
  const createCourse = useCreateCourse({ mutationConfig: { onSuccess: onClose, meta: { showsErrorInForm: true } } });
  const form = useForm<CourseNameInput>({
    resolver: zodResolver(courseNameSchema),
    defaultValues: { name: "" },
  });

  const readableIds = new Set(readableDocuments.map((document) => document.id));
  const selectedIds = chosenIds.filter((documentId) => readableIds.has(documentId));
  const emptied = findEmptiedCourses({
    documents: documentsQuery.data ?? [],
    courses: coursesQuery.data ?? [],
    leavingIds: selectedIds,
  });
  const isPending = createCourse.isPending;
  const canCreate = selectedIds.length > 0 && !coursesQuery.isPending && !isPending;
  const nameError = form.formState.errors.name?.message;

  function toggle(documentId: string) {
    if (chosenIds.includes(documentId)) {
      setChosenIds(chosenIds.filter((chosenId) => chosenId !== documentId));
      return;
    }
    setChosenIds([...chosenIds, documentId]);
  }

  function save({ name }: CourseNameInput) {
    createCourse.mutate({ name, documentIds: selectedIds, confirmEmptied: emptied.length > 0 });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New course"
      footer={
        <FormActions
          note={`${selectedIds.length} selected`}
          submitLabel="Create"
          formId={formId}
          isSubmitDisabled={!canCreate}
          isCancelDisabled={isPending}
          onCancel={onClose}
        />
      }
    >
      <div className="flex flex-col gap-5">
        <form id={formId} onSubmit={form.handleSubmit(save)} className="flex flex-col gap-2">
          <FormField
            id={inputId}
            label="Name"
            placeholder="Course name"
            error={nameError}
            readOnly={isPending}
            {...form.register("name")}
          />
          <FormError message={createCourse.error?.message} />
        </form>
        <fieldset disabled={isPending} className="min-w-0">
          <legend className="mb-1.5 text-sm text-fg-secondary">Documents</legend>
          <DocumentChoices isSelected={(documentId) => chosenIds.includes(documentId)} onToggle={toggle} />
        </fieldset>
        <EmptiedCoursesWarning emptied={emptied} />
      </div>
    </Modal>
  );
}
