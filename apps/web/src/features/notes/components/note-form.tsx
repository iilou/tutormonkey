"use client";

import { type FormEvent, useEffect, useId, useRef } from "react";

import { FormActions } from "@/components/ui/form-actions";
import { FormError } from "@/components/ui/form-error";
import { FormField } from "@/components/ui/form-field";
import { Label, Textarea } from "@/components/ui/input";

import type { NotesEditor } from "../hooks/use-notes-editor";

const MAX_TITLE_LENGTH = 120;
const MAX_CONTENT_LENGTH = 20_000;

export function NoteForm({ label, editor }: { label: string; editor: NotesEditor }) {
  const contentField = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const contentId = useId();
  const { draft, isPending } = editor;
  const isEmpty = draft.content.trim() === "";

  useEffect(() => {
    contentField.current?.focus();
  }, []);

  function save(event: FormEvent) {
    event.preventDefault();
    editor.save();
  }

  return (
    <form aria-label={label} onSubmit={save} className="flex flex-col gap-3">
      <FormField
        id={titleId}
        label="Title"
        value={draft.title}
        maxLength={MAX_TITLE_LENGTH}
        disabled={isPending}
        onChange={(event) => editor.change({ title: event.target.value })}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={contentId}>Text</Label>
        <Textarea
          ref={contentField}
          id={contentId}
          rows={8}
          value={draft.content}
          maxLength={MAX_CONTENT_LENGTH}
          disabled={isPending}
          onChange={(event) => editor.change({ content: event.target.value })}
        />
      </div>
      <FormError message={editor.error?.message} />
      <FormActions
        submitLabel={isPending ? "Saving…" : "Save"}
        isSubmitDisabled={isEmpty || isPending}
        isCancelDisabled={isPending}
        onCancel={editor.close}
      />
    </form>
  );
}
