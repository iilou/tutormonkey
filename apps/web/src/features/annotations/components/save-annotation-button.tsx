"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { SavedAnnotation } from "@/types/api";
import { locationLabel, pageLocation } from "@/utils/locations";

import { useSaveReply } from "../api/save-reply";

type SaveAnnotationButtonProps = {
  messageId: string;
  savedAnnotation: SavedAnnotation | null;
  openDocumentId: string;
  openPage: number;
  onSaved: () => Promise<unknown>;
};

export function SaveAnnotationButton({
  messageId,
  savedAnnotation,
  openDocumentId,
  openPage,
  onSaved,
}: SaveAnnotationButtonProps) {
  const saveReply = useSaveReply({ mutationConfig: { onSuccess: onSaved } });
  const isSaved = savedAnnotation !== null;

  let label = "Save as annotation";
  if (savedAnnotation) {
    label = describePlace(savedAnnotation, openDocumentId);
  } else if (saveReply.isPending) {
    label = "Saving annotation…";
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Button
        variant="ghost"
        size="sm"
        className="max-w-full self-start disabled:opacity-100"
        onClick={() => saveReply.mutate({ messageId, openDocumentId, openPage })}
        disabled={isSaved || saveReply.isPending}
      >
        {isSaved && <BookmarkCheck className="text-fg" />}
        {!isSaved && <Bookmark />}
        <span className="truncate">{label}</span>
      </Button>
      {saveReply.error && !isSaved && (
        <p role="alert" className="text-danger">
          {saveReply.error.message}
        </p>
      )}
    </div>
  );
}

function describePlace(annotation: SavedAnnotation, openDocumentId: string) {
  const page = locationLabel(pageLocation(annotation.file_type, annotation.page)).toLowerCase();
  if (annotation.document_id === openDocumentId) {
    return `Saved on ${page}`;
  }
  return `Saved on ${page} of ${annotation.display_name}`;
}
