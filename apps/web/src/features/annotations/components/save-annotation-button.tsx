"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";

import { Button } from "@/components/ui/button";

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
    <div className="flex flex-col gap-1">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 self-start disabled:opacity-100"
        onClick={() => saveAnnotation.mutate({ documentId, messageId })}
        disabled={isSaved || saveAnnotation.isPending}
      >
        {isSaved && <BookmarkCheck className="text-fg" />}
        {!isSaved && <Bookmark />}
        {label}
      </Button>
      {saveAnnotation.error && !isSaved && (
        <p role="alert" className="text-danger">
          {saveAnnotation.error.message}
        </p>
      )}
    </div>
  );
}
