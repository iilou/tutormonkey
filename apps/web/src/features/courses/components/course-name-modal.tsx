"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useId } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

import { type CourseNameInput, courseNameSchema } from "../api/create-course";

type CourseNameModalProps = {
  isPending: boolean;
  errorMessage: string | undefined;
  onSubmit: (data: CourseNameInput) => void;
  onClose: () => void;
};

export function CourseNameModal({
  isPending,
  errorMessage,
  onSubmit,
  onClose,
}: CourseNameModalProps) {
  const formId = useId();
  const inputId = useId();
  const form = useForm<CourseNameInput>({
    resolver: zodResolver(courseNameSchema),
    defaultValues: { name: "" },
  });
  const nameError = form.formState.errors.name?.message;

  return (
    <Modal
      open
      onClose={onClose}
      title="New course"
      footer={
        <>
          <Button variant="secondary" size="sm" disabled={isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" size="sm" disabled={isPending}>
            Create
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-2">
        <Label htmlFor={inputId} className="sr-only">
          Name
        </Label>
        <Input
          id={inputId}
          variant="underline"
          glyph="#"
          placeholder="Course name"
          disabled={isPending}
          {...form.register("name")}
        />
        {nameError && <p className="text-danger">{nameError}</p>}
        {errorMessage && (
          <p role="alert" className="text-danger">
            {errorMessage}
          </p>
        )}
      </form>
    </Modal>
  );
}
