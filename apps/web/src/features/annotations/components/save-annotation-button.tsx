"use client";

import { Icon } from "@/components/ui/icon";

import { useSaveAnnotation } from "../api/save-annotation";

type SaveAnnotationButtonProps = {
  documentId: string;
  messageId: string;
  isSaved: boolean;
};

export function SaveAnnotationButton({ documentId, messageId, isSaved }: SaveAnnotationButtonProps) {
  const saveAnnotation = useSaveAnnotation();

  let label = "Save as annotation";
  if (isSaved) {
    label = "Saved as annotation";
  } else if (saveAnnotation.isPending) {
    label = "Saving annotation…";
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => saveAnnotation.mutate({ documentId, messageId })}
        disabled={isSaved || saveAnnotation.isPending}
        className="button min-h-8 bg-destructive-surface px-2.5 text-xs text-destructive hover:enabled:border-destructive"
      >
        <Icon name="save-bookmark" />
        {label}
      </button>
      {saveAnnotation.error && !isSaved && (
        <p role="alert" className="text-destructive">
          {saveAnnotation.error.message}
        </p>
      )}
    </div>
  );
}
