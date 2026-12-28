"use client";

import { type FormEvent, type KeyboardEvent, useEffect, useRef } from "react";
import { useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { cn } from "@/utils/cn";

import type { NoteDraft, NotesEditor } from "../hooks/use-notes-editor";
import { headingFor } from "./heading-styles";
import { LevelPicker } from "./level-picker";

const MAX_TITLE_LENGTH = 120;
const MAX_CONTENT_LENGTH = 20_000;
const FIELD_STYLES =
  "field-sizing-content w-full resize-none bg-transparent p-0 placeholder:text-fg-muted disabled:opacity-50";

type NoteFormProps = {
  label: string;
  editor: NotesEditor;
  possibleLevels: number[];
  onSave: () => void;
};

export function NoteForm({ label, editor, possibleLevels, onSave }: NoteFormProps) {
  const element = useRef<HTMLFormElement>(null);
  const { form, level, isPending, isNew } = editor;
  const [title, content] = useWatch({ control: form.control, name: ["title", "content"] });
  const canSave = !isPending && (content.trim() !== "" || title.trim() !== "");

  useEffect(() => {
    const firstField = findField(element.current, isNew ? "title" : "content");
    firstField?.focus();
    firstField?.setSelectionRange(firstField.value.length, firstField.value.length);
    element.current?.scrollIntoView?.({ block: "nearest" });
  }, [isNew]);

  function save(event: FormEvent) {
    event.preventDefault();
    if (canSave) {
      onSave();
    }
  }

  function handleKeys(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) {
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    } else if (event.target === findField(event.currentTarget, "title")) {
      event.preventDefault();
      findField(event.currentTarget, "content")?.focus();
    }
  }

  return (
    <form ref={element} aria-label={label} onSubmit={save} onKeyDown={handleKeys} className="flex flex-col gap-1">
      <div className={cn("font-medium tracking-[-0.01em]", headingFor(level).style)}>
        <textarea
          {...form.register("title", { setValueAs: (value: string) => value.replace(/\n/g, " ") })}
          rows={1}
          aria-label="Title"
          placeholder="Heading"
          maxLength={MAX_TITLE_LENGTH}
          disabled={isPending}
          className={cn(FIELD_STYLES, "block text-[length:inherit]!")}
        />
      </div>
      <textarea
        {...form.register("content")}
        rows={3}
        aria-label="Text"
        placeholder="Text"
        maxLength={MAX_CONTENT_LENGTH}
        disabled={isPending}
        className={cn(FIELD_STYLES, "min-h-16 text-sm leading-relaxed text-fg-secondary")}
      />
      <FormError message={editor.error?.message} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LevelPicker
          level={level}
          possibleLevels={possibleLevels}
          disabled={isPending}
          onChange={editor.changeLevel}
        />
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" disabled={isPending} onClick={editor.close}>
            Cancel
          </Button>
          <Button size="sm" type="submit" variant="primary" disabled={!canSave}>
            {isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function findField(form: HTMLFormElement | null, name: keyof NoteDraft) {
  return form?.querySelector<HTMLTextAreaElement>(`[name="${name}"]`);
}
