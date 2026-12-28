import { NotesPanel } from "@/features/notes/components/notes-panel";
import type { DocumentMetadata } from "@/types/api";

import type { DocumentNotes } from "./use-document-notes";

type DocumentNotesPanelProps = {
  document: DocumentMetadata;
  currentPage: number;
  pageCount: number | null;
  notes: DocumentNotes;
  canChangeView: boolean;
  onDeleted: () => void;
};

export function DocumentNotesPanel({
  document,
  currentPage,
  pageCount,
  notes,
  canChangeView,
  onDeleted,
}: DocumentNotesPanelProps) {
  return (
    <div data-pages-open-in-place onClickCapture={notes.followLink} className="h-full">
      <NotesPanel
        courseId={document.course_id}
        openPage={{
          documentId: document.id,
          documentName: document.display_name,
          fileType: document.file_type,
          page: currentPage,
          pageCount,
        }}
        workspace={notes.workspace}
        onDeleted={onDeleted}
        view={notes.view}
        onViewChange={canChangeView ? notes.switchView : undefined}
      />
    </div>
  );
}
