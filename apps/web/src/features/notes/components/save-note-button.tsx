"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import type { Note, SavedNote } from "@/types/api";

import { useNotes } from "../api/get-notes";
import { useSaveReply } from "../api/save-reply";
import { findRow, formatPath, toOutline } from "../utils/outline";
import { SavedReplyNotice } from "./saved-reply-notice";

type SaveNoteButtonProps = {
  messageId: string;
  savedNote: SavedNote | null;
  openDocumentId: string;
  courseId: string;
  onChanged: () => Promise<unknown>;
  onShow: (noteId: string) => void;
};

export function SaveNoteButton({
  messageId,
  savedNote,
  openDocumentId,
  courseId,
  onChanged,
  onShow,
}: SaveNoteButtonProps) {
  const [justSaved, setJustSaved] = useState<Note | null>(null);
  const notesQuery = useNotes({ courseId });
  const saveReply = useSaveReply({
    mutationConfig: {
      onSuccess: (note) => {
        setJustSaved(note);
        return onChanged();
      },
    },
  });
  const isSaved = savedNote !== null;
  const rows = isSaved ? toOutline(notesQuery.data ?? []) : [];

  let label = "Save as note";
  if (savedNote) {
    const row = findRow(rows, savedNote.id);
    label = `Saved to ${row ? formatPath(row.path) : savedNote.course_name}`;
  } else if (saveReply.isPending) {
    label = "Saving note…";
  }

  return (
    <>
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
      {isSaved && justSaved && (
        <SavedReplyNotice saved={justSaved} rows={rows} onShow={onShow} onUndone={onChanged} />
      )}
    </>
  );
}
