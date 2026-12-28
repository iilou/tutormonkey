"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";

import { IconButton } from "@/components/ui/button";
import type { SavedNote } from "@/types/api";
import { locationLabel, pageLocation } from "@/utils/locations";

import { useSaveReply } from "../api/save-reply";

type SaveNoteButtonProps = {
  messageId: string;
  savedNote: SavedNote | null;
  openDocumentId: string;
  openPage: number;
  onSaved: () => Promise<unknown>;
};

export function SaveNoteButton({
  messageId,
  savedNote,
  openDocumentId,
  openPage,
  onSaved,
}: SaveNoteButtonProps) {
  const saveReply = useSaveReply({ mutationConfig: { onSuccess: onSaved } });
  const isSaved = savedNote !== null;

  let label = "Save as note";
  if (savedNote) {
    label = describePlace(savedNote, openDocumentId);
  } else if (saveReply.isPending) {
    label = "Saving note…";
  }

  return (
    <IconButton
      label={label}
      size="sm"
      className="disabled:pointer-events-auto disabled:cursor-default disabled:opacity-100"
      onClick={() => saveReply.mutate({ messageId, openDocumentId, openPage })}
      disabled={isSaved || saveReply.isPending}
    >
      {isSaved && <BookmarkCheck className="text-fg" />}
      {!isSaved && <Bookmark />}
    </IconButton>
  );
}

function describePlace(note: SavedNote, openDocumentId: string) {
  const page = locationLabel(pageLocation(note.file_type, note.page)).toLowerCase();
  if (note.document_id === openDocumentId) {
    return `Saved on ${page}`;
  }
  return `Saved on ${page} of ${note.display_name}`;
}
