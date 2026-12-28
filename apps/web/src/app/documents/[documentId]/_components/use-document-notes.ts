import type { MouseEvent } from "react";

import { paths } from "@/config/paths";
import type { NotesView } from "@/features/notes/components/notes-view-switch";
import { useNotesWorkspace } from "@/features/notes/hooks/use-notes-workspace";
import { useStableCallback } from "@/hooks/use-stable-callback";
import type { DocumentLocation, DocumentMetadata } from "@/types/api";
import { parseSourceLocation } from "@/utils/locations";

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
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    const isPlainClick = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    if (!link || !isPlainClick || link.origin !== window.location.origin) {
      return;
    }
    const location = parseSourceLocation(Object.fromEntries(new URLSearchParams(link.search)));
    const isThisDocument = link.pathname === paths.document.getHref(document.id);
    if (location && isThisDocument) {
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
