"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { FormActions } from "@/components/ui/form-actions";
import { FormError } from "@/components/ui/form-error";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import type { Course } from "@/types/api";

import { type CourseNameInput, courseNameSchema, useCreateCourse } from "../api/create-course";
import { useSetCourseDocuments } from "../api/set-course-documents";
import { useReadableDocuments } from "../hooks/use-readable-documents";
import { DocumentChoices } from "./document-choices";

export function NewCourseModal({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const inputId = useId();
  const { readableDocuments } = useReadableDocuments();
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  const [createdCourse, setCreatedCourse] = useState<Course | null>(null);
  const mutationConfig = { meta: { showsErrorInForm: true } };
  const createCourse = useCreateCourse({ mutationConfig });
  const setCourseDocuments = useSetCourseDocuments({ mutationConfig });
  const form = useForm<CourseNameInput>({
    resolver: zodResolver(courseNameSchema),
    defaultValues: { name: "" },
  });

  const readableIds = new Set(readableDocuments.map((document) => document.id));
  const selectedIds = chosenIds.filter((documentId) => readableIds.has(documentId));
  const isPending = createCourse.isPending || setCourseDocuments.isPending;
  const nameError = form.formState.errors.name?.message;
  let documentsError: string | null = null;
  if (setCourseDocuments.isError) {
    documentsError = "The course was created, but its documents weren’t added. Try again.";
  }
  let submitLabel = "Create";
  if (createdCourse) {
    submitLabel = "Add documents";
  }

  function toggle(documentId: string) {
    if (chosenIds.includes(documentId)) {
      setChosenIds(chosenIds.filter((chosenId) => chosenId !== documentId));
      return;
    }
    setChosenIds([...chosenIds, documentId]);
  }

  async function save(data: CourseNameInput) {
    try {
      const course = createdCourse ?? (await createCourse.mutateAsync(data));
      setCreatedCourse(course);
      if (selectedIds.length > 0) {
        await setCourseDocuments.mutateAsync({ courseId: course.id, documentIds: selectedIds });
      }
      onClose();
    } catch {
      return;
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New course"
      footer={
        <FormActions
          note={`${selectedIds.length} selected`}
          submitLabel={submitLabel}
          formId={formId}
          isSubmitDisabled={isPending}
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
            readOnly={isPending || createdCourse !== null}
            {...form.register("name")}
          />
          <FormError message={createCourse.error?.message} />
        </form>
        <fieldset disabled={isPending} className="min-w-0">
          <legend className="mb-1.5 text-sm text-fg-secondary">Documents (optional)</legend>
          <DocumentChoices isSelected={(documentId) => chosenIds.includes(documentId)} onToggle={toggle} />
        </fieldset>
        <FormError message={documentsError} />
      </div>
    </Modal>
  );
}
