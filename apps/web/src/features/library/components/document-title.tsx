"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Undo2 } from "lucide-react";
import { type KeyboardEvent, type RefObject, useRef } from "react";
import { useForm } from "react-hook-form";

import { IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DocumentMetadata } from "@/types/api";

import {
  type DocumentNameInput,
  documentNameSchema,
  useRenameDocument,
} from "../api/rename-document";

type TitleTone = "default" | "paper";

const toneStyles: Record<TitleTone, string> = {
  default: "border-transparent font-medium hover:border-line [&_input]:text-ellipsis",
  paper: "border-document-fg/30 font-semibold [&_input]:text-document-fg",
};

export function DocumentTitle({
  document,
  inputRef,
  previousName = null,
  onRenamed,
  onClose,
  tone = "default",
}: {
  document: DocumentMetadata;
  inputRef: RefObject<HTMLInputElement | null>;
  previousName?: string | null;
  onRenamed: (previousName: string | null) => void;
  onClose?: () => void;
  tone?: TitleTone;
}) {
  const isCancelling = useRef(false);
  const form = useForm<DocumentNameInput>({
    resolver: zodResolver(documentNameSchema),
    defaultValues: { display_name: document.display_name },
  });
  const renameDocument = useRenameDocument();
  const registration = form.register("display_name");
  const nameError = form.formState.errors.display_name?.message;
  const errorMessage = nameError ?? renameDocument.error?.message;

  function save(data: DocumentNameInput) {
    const isUnchanged = data.display_name === document.display_name;
    if (isUnchanged) {
      form.reset({ display_name: document.display_name });
      onClose?.();
      return;
    }
    const nameBefore = document.display_name;
    renameDocument.mutate(
      { documentId: document.id, data },
      { onSuccess: () => onRenamed(nameBefore) },
    );
  }

  function undoRename() {
    if (!previousName) {
      return;
    }
    const data = { display_name: previousName };
    renameDocument.mutate(
      { documentId: document.id, data },
      { onSuccess: () => onRenamed(null) },
    );
  }

  function saveOnLeave() {
    if (isCancelling.current) {
      isCancelling.current = false;
      return;
    }
    form.handleSubmit(save)();
  }

  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      isCancelling.current = true;
      form.reset({ display_name: document.display_name });
      renameDocument.reset();
      event.currentTarget.blur();
      onClose?.();
    }
  }

  return (
    <div className="relative z-10 flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1">
        <Input
          variant="underline"
          aria-label={`Name of ${document.display_name}`}
          aria-invalid={Boolean(errorMessage)}
          title={document.display_name}
          disabled={renameDocument.isPending}
          className={toneStyles[tone]}
          {...registration}
          ref={(element) => {
            registration.ref(element);
            inputRef.current = element;
          }}
          onBlur={(event) => {
            registration.onBlur(event);
            saveOnLeave();
          }}
          onKeyDown={handleKeys}
        />
        {previousName && (
          <IconButton
            label={`Undo rename, back to ${previousName}`}
            size="sm"
            disabled={renameDocument.isPending}
            onClick={undoRename}
            className="opacity-0 group-focus-within/cell:opacity-100 group-hover/cell:opacity-100 focus-visible:opacity-100"
          >
            <Undo2 />
          </IconButton>
        )}
      </div>
      {errorMessage && (
        <p role="alert" className="text-xs text-danger">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
