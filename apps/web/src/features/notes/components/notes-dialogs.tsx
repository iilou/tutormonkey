import { findRow, type OutlineRow, type Place } from "../utils/outline";
import { DeleteSectionDialog } from "./delete-section-dialog";
import { LinkPageDialog } from "./link-page-dialog";
import { MoveDialog } from "./move-dialog";
import type { NoteDialog, OpenPage } from "./notes-context";

type NotesDialogsProps = {
  dialog: NoteDialog | null;
  rows: OutlineRow[];
  openPage: OpenPage;
  onMove: (noteId: string, place: Place) => void;
  onDelete: (noteId: string) => void;
  onClose: () => void;
};

export function NotesDialogs({ dialog, rows, openPage, onMove, onDelete, onClose }: NotesDialogsProps) {
  const note = findRow(rows, dialog?.noteId ?? null)?.note;
  if (!dialog || !note) {
    return null;
  }
  if (dialog.kind === "move") {
    return <MoveDialog rows={rows} noteId={note.id} onMove={onMove} onClose={onClose} />;
  }
  if (dialog.kind === "link") {
    return <LinkPageDialog note={note} openPage={openPage} onClose={onClose} />;
  }
  return <DeleteSectionDialog rows={rows} noteId={note.id} onDelete={() => onDelete(note.id)} onClose={onClose} />;
}
