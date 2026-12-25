"use client";

import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";

const MAX_TITLE_LENGTH = 120;
const MAX_CONTENT_LENGTH = 20_000;

export type AnnotationDraft = { title: string; content: string };

type AnnotationFormProps = {
  label: string;
  initialDraft: AnnotationDraft;
  isPending: boolean;
  error: Error | null;
  onSave: (draft: AnnotationDraft) => void;
  onCancel: () => void;
  onUnsavedChange: (hasUnsaved: boolean) => void;
};

export function AnnotationForm({
  label,
  initialDraft,
  isPending,
  error,
  onSave,
  onCancel,
  onUnsavedChange,
}: AnnotationFormProps) {
  const [title, setTitle] = useState(initialDraft.title);
  const [content, setContent] = useState(initialDraft.content);
  const contentField = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const contentId = useId();
  const isUnsaved = title !== initialDraft.title || content !== initialDraft.content;
  const isEmpty = content.trim() === "";

  useEffect(() => {
    contentField.current?.focus();
  }, []);

  useEffect(() => {
    onUnsavedChange(isUnsaved);
    return () => onUnsavedChange(false);
  }, [isUnsaved, onUnsavedChange]);

  function save(event: FormEvent) {
    event.preventDefault();
    onSave({ title: title.trim(), content });
  }

  return (
    <form aria-label={label} onSubmit={save} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={titleId}>Title</Label>
        <Input
          id={titleId}
          value={title}
          maxLength={MAX_TITLE_LENGTH}
          placeholder="Leave blank to have one written"
          disabled={isPending}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={contentId}>Text (Markdown)</Label>
        <Textarea
          ref={contentField}
          id={contentId}
          rows={8}
          value={content}
          maxLength={MAX_CONTENT_LENGTH}
          disabled={isPending}
          onChange={(event) => setContent(event.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error.message}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={isPending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="solid" size="sm" disabled={isEmpty || isPending}>
          {isPending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
