import type { MouseEvent } from "react";

import type { NotesView } from "@/features/notes/components/notes-view-switch";
import { useNotesWorkspace } from "@/features/notes/hooks/use-notes-workspace";
import { useStableCallback } from "@/hooks/use-stable-callback";
import type { DocumentLocation, DocumentMetadata } from "@/types/api";

import { findClickedLink, readPageInDocument } from "./page-link";
import { useNotesWindow } from "./use-notes-window";

type DocumentNotesOptions = {
  document: DocumentMetadata;
  isSmallViewport: boolean;
  openNotesPanel: () => void;
  onOpenLocation: (location: DocumentLocation) => void;
};

export type DocumentNotes = ReturnType<typeof useDocumentNotes>;

export function useDocumentNotes({ document, isSmallViewport, openNotesPanel, onOpenLocation }: DocumentNotesOptions) {
  const workspace = useNotesWorkspace(document.course_id);
  const { view: savedView, box, changeBox, changeView, leaveFull } = useNotesWindow();
  let view = savedView;
  if (isSmallViewport) {
    view = "panel";
  }

  function switchView(nextView: NotesView) {
    if (nextView === "panel") {
      openNotesPanel();
    }
    changeView(nextView);
  }

  function uncoverReader() {
    if (view === "full" && leaveFull() === "panel") {
      openNotesPanel();
    }
  }

  const showNote = useStableCallback((noteId: string) => {
    workspace.navigation.open(noteId);
    if (view === "panel") {
      openNotesPanel();
    }
  });

  function followLink(event: MouseEvent<HTMLElement>) {
    const link = findClickedLink(event);
    if (!link) {
      return;
    }
    const location = readPageInDocument(link, document.id);
    if (location) {
      event.preventDefault();
      uncoverReader();
      onOpenLocation(location);
      return;
    }
    if (!workspace.editor.hasUnsaved) {
      uncoverReader();
    }
  }

  return { workspace, view, box, changeBox, switchView, uncoverReader, showNote, followLink };
}
