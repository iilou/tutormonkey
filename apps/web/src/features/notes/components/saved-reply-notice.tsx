import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { Note } from "@/types/api";

import { useDeleteNote } from "../api/delete-note";
import { useMoveNote } from "../api/move-note";
import { describePlace, findRow, type OutlineRow } from "../utils/outline";
import { MoveDialog } from "./move-dialog";

type SavedReplyNoticeProps = {
  saved: Note;
  rows: OutlineRow[];
  onShow: (noteId: string) => void;
  onUndone: () => void;
};

export function SavedReplyNotice({ saved, rows, onShow, onUndone }: SavedReplyNoticeProps) {
  const [isMoving, setIsMoving] = useState(false);
  const moveNote = useMoveNote();
  const deleteNote = useDeleteNote({ mutationConfig: { onSuccess: onUndone } });
  const row = findRow(rows, saved.id);
  if (!row) {
    return null;
  }
  const { note, hasChildren } = row;
  const isUntouched = note.title === saved.title && note.content === saved.content && note.page_links.length === 0;
  const canUndo = isUntouched && !hasChildren;

  return (
    <div className="basis-full pl-1.5">
      <p role="status" className="pt-1 text-sm wrap-anywhere text-fg-secondary">
        {describePlace("Saved", row)}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => onShow(note.id)}>
          Show
        </Button>
        <Button size="sm" onClick={() => setIsMoving(true)}>
          Move
        </Button>
        {canUndo && (
          <Button
            size="sm"
            disabled={deleteNote.isPending}
            onClick={() => deleteNote.mutate({ courseId: note.course_id, noteId: note.id })}
          >
            Undo
          </Button>
        )}
      </div>
      {isMoving && (
        <MoveDialog
          rows={rows}
          noteId={note.id}
          onMove={(noteId, place) => moveNote.mutate({ courseId: note.course_id, noteId, place })}
          onClose={() => setIsMoving(false)}
        />
      )}
    </div>
  );
}
