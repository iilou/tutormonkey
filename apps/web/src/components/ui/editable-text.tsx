"use client";

import { type KeyboardEvent, useRef, useState } from "react";

import { FormError } from "@/components/ui/form-error";
import { cn } from "@/utils/cn";
import { errorMessage } from "@/utils/error-message";

const sizes = {
  body: "text-sm leading-relaxed text-fg-secondary pointer-coarse:text-base",
  label: "text-[0.875rem] leading-snug font-semibold text-fg pointer-coarse:text-base",
  title: "font-display text-[1.375rem] leading-tight font-light tracking-[-0.02em] text-fg",
  display: "text-4xl text-fg",
};

const boxStyles = "px-1.5 py-1 break-words whitespace-pre-wrap";

type EditableTextProps = {
  label: string;
  value: string;
  onSave: (value: string) => Promise<unknown>;
  size?: keyof typeof sizes;
  maxLength: number;
  placeholder?: string;
  isRequired?: boolean;
};

export function EditableText({
  label,
  value,
  onSave,
  size = "body",
  maxLength,
  placeholder = "",
  isRequired = false,
}: EditableTextProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isCancelling = useRef(false);
  const shownText = draft ?? value;
  const isDisplay = size === "display";

  function cancel() {
    setDraft(null);
    setError(null);
  }

  async function save() {
    const nextValue = shownText.replace(/\s+/g, " ").trim();
    const isMissing = isRequired && nextValue === "";
    if (isMissing || nextValue === value) {
      cancel();
      return;
    }

    setDraft(nextValue);
    setError(null);
    try {
      await onSave(nextValue);
      setDraft((current) => (current === nextValue ? null : current));
    } catch (saveError) {
      setError(errorMessage(saveError));
    }
  }

  function finishEditing() {
    if (isCancelling.current) {
      isCancelling.current = false;
      cancel();
      return;
    }
    void save();
  }

  function handleKeys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }
    const isCancel = event.key === "Escape";
    if (!isCancel && event.key !== "Enter") {
      return;
    }
    event.preventDefault();
    isCancelling.current = isCancel;
    event.currentTarget.blur();
  }

  return (
    <span className="flex min-w-0 flex-col items-start">
      <span className={cn("relative -mx-1.5 block max-w-[calc(100%+0.75rem)] min-w-12", isDisplay && "headline", sizes[size])}>
        <span aria-hidden="true" className={cn("block", !isDisplay && "invisible", isDisplay && "headline-fill leading-[1.1]", boxStyles)}>
          {shownText || placeholder}
        </span>
        <textarea
          rows={1}
          aria-label={label}
          aria-invalid={error !== null}
          value={shownText}
          placeholder={placeholder}
          maxLength={maxLength}
          spellCheck={false}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={finishEditing}
          onKeyDown={handleKeys}
          className={cn(
            "absolute inset-0 size-full cursor-text resize-none overflow-hidden rounded-tab bg-transparent text-[length:inherit]! placeholder:text-fg-muted",
            "transition-colors duration-150 ease-out hover:bg-hover focus:bg-active focus-visible:ring-1 focus-visible:ring-focus",
            boxStyles,
            isDisplay && "text-transparent caret-fg",
          )}
        />
      </span>
      <FormError message={error} />
    </span>
  );
}
