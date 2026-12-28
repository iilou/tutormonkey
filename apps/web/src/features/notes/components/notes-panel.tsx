"use client";

import { type ReactNode, useMemo, useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { TabPanel } from "@/components/ui/tabs";

import { useDeleteNote } from "../api/delete-note";
import { useNotes } from "../api/get-notes";
import { useMoveNote } from "../api/move-note";
import { useIsWide } from "../hooks/use-is-wide";
import type { NotesWorkspace } from "../hooks/use-notes-workspace";
import { findPlace, findRow, type Place, toOutline } from "../utils/outline";
import { MoveNotice } from "./move-notice";
import { NewSectionButton } from "./new-section-button";
import { type NoteDialog, NotesContext, type OpenPage } from "./notes-context";
import { NotesDialogs } from "./notes-dialogs";
import { NotesLayout } from "./notes-layout";
import { NOTES_VIEW_ID, type NotesView, NotesViewSwitch } from "./notes-view-switch";
import { SectionActionsContext, useSectionActions } from "./section-actions";

const MIN_SPLIT_WIDTH = 640;

type NotesPanelProps = {
  courseId: string;
  openPage: OpenPage;
  workspace: NotesWorkspace;
  onDeleted: () => void;
  view?: NotesView;
  onViewChange?: (view: NotesView) => void;
};

export function NotesPanel({ courseId, openPage, workspace, onDeleted, view = "panel", onViewChange }: NotesPanelProps) {
  const { editor, navigation } = workspace;
  const notesQuery = useNotes({ courseId });
  const moveNote = useMoveNote();
  const deleteNote = useDeleteNote({ mutationConfig: { onSuccess: onDeleted } });
  const [dialog, setDialog] = useState<NoteDialog | null>(null);
  const [isWide, measure] = useIsWide(MIN_SPLIT_WIDTH);
  const rows = useMemo(() => toOutline(notesQuery.data ?? []), [notesQuery.data]);
  const sectionActions = useSectionActions({ rows, workspace, openDialog: setDialog });

  function move(noteId: string, place: Place) {
    const previousPlace = findPlace(rows, noteId);
    navigation.setLastMove(null);
    moveNote.mutate(
      { courseId, noteId, place },
      { onSuccess: () => navigation.setLastMove({ noteId, previousPlace }) },
    );
  }

  function undoMove() {
    if (navigation.lastMove) {
      const { noteId, previousPlace } = navigation.lastMove;
      navigation.setLastMove(null);
      moveNote.mutate({ courseId, noteId, place: previousPlace });
    }
  }

  function deleteSection(noteId: string) {
    navigation.setLastMove(null);
    deleteNote.mutate({ courseId, noteId });
  }

  const context = {
    ...workspace,
    courseId,
    rows,
    openDocumentId: openPage.documentId,
    isSplit: view === "full" && isWide,
    move,
  };

  let body: ReactNode = <NotesLayout />;
  if (notesQuery.isPending) {
    body = (
      <p role="status" className="px-4 text-fg-muted">
        Loading notes…
      </p>
    );
  } else if (!notesQuery.data) {
    body = <LoadError message="Couldn’t load notes." onRetry={notesQuery.refetch} className="mx-4" />;
  } else if (rows.length === 0 && !editor.isOpen) {
    body = (
      <div className="px-4">
        <EmptyState
          size="panel"
          headingLevel="h3"
          title="No notes yet"
          message="Every document in this course shares its notes. Write a section, or save a reply from the chat."
        >
          <NewSectionButton hasText />
        </EmptyState>
      </div>
    );
  }

  const content = <SectionActionsContext value={sectionActions}>{body}</SectionActionsContext>;

  return (
    <NotesContext value={context}>
      <section ref={measure} aria-labelledby="notes-heading" className="flex h-full min-h-0 flex-col">
        <h2 id="notes-heading" className="sr-only">
          Notes
        </h2>
        {onViewChange && (
          <div className="shrink-0 px-4 py-2">
            <NotesViewSwitch view={view} onChange={onViewChange} />
          </div>
        )}
        {onViewChange && (
          <TabPanel idPrefix={NOTES_VIEW_ID} tab={view} activeTab={view} className="min-h-0 flex-1">
            {content}
          </TabPanel>
        )}
        {!onViewChange && <div className="min-h-0 flex-1 pt-2">{content}</div>}
        <MoveNotice row={findRow(rows, navigation.lastMove?.noteId ?? null)} onUndo={undoMove} />
      </section>
      <NotesDialogs
        dialog={dialog}
        rows={rows}
        openPage={openPage}
        onMove={move}
        onDelete={deleteSection}
        onClose={() => setDialog(null)}
      />
    </NotesContext>
  );
}
