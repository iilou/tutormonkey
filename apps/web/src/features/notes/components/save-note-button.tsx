"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";

import { IconButton } from "@/components/ui/button";
import type { SavedNote } from "@/types/api";

import { useSaveReply } from "../api/save-reply";

type SaveNoteButtonProps = {
  messageId: string;
  savedNote: SavedNote | null;
  openDocumentId: string;
  onSaved: () => Promise<unknown>;
};

export function SaveNoteButton({ messageId, savedNote, openDocumentId, onSaved }: SaveNoteButtonProps) {
  const saveReply = useSaveReply({ mutationConfig: { onSuccess: onSaved } });
  const isSaved = savedNote !== null;

  let label = "Save as note";
  if (savedNote) {
    label = `Saved to ${savedNote.course_name}`;
  } else if (saveReply.isPending) {
    label = "Saving note…";
  }

  return (
    <IconButton
      label={label}
      size="sm"
      className="disabled:pointer-events-auto disabled:cursor-default disabled:opacity-100"
      onClick={() => saveReply.mutate({ messageId, openDocumentId })}
      disabled={isSaved || saveReply.isPending}
    >
      {isSaved && <BookmarkCheck className="text-fg" />}
      {!isSaved && <Bookmark />}
    </IconButton>
  );
}
