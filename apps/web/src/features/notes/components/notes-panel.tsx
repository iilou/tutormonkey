"use client";

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TabPanel } from "@/components/ui/tabs";

import { useNotes } from "../api/get-notes";
import { useFocusAfter } from "../hooks/use-focus-after";
import type { NotesEditor } from "../hooks/use-notes-editor";
import { NotesList } from "./notes-list";
import { NOTES_VIEW_ID, type NotesView, NotesViewSwitch } from "./notes-view-switch";

const BODY_STYLES = "min-h-0 flex-1 overflow-auto px-4 pb-4";

type NotesPanelProps = {
  courseId: string;
  documentId: string;
  editor: NotesEditor;
  onDeleted: () => void;
  view?: NotesView;
  onViewChange?: (view: NotesView) => void;
};

export function NotesPanel({ view = "panel", onViewChange, ...listProps }: NotesPanelProps) {
  const { courseId, editor } = listProps;
  const notesQuery = useNotes({ courseId });
  const newButton = useFocusAfter<HTMLButtonElement>(editor.isNew);
  const list = <NotesList {...listProps} />;

  return (
    <section aria-labelledby="notes-heading" className="flex h-full min-h-0 flex-col">
      <h2 id="notes-heading" className="sr-only">
        Notes
      </h2>
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2">
        {onViewChange && <NotesViewSwitch view={view} onChange={onViewChange} />}
        <Button
          ref={newButton}
          size="sm"
          className="ml-auto"
          disabled={!notesQuery.data || editor.isOpen}
          onClick={editor.startNew}
        >
          <Plus />
          New note
        </Button>
      </div>
      {onViewChange && (
        <TabPanel idPrefix={NOTES_VIEW_ID} tab={view} activeTab={view} className={BODY_STYLES}>
          {list}
        </TabPanel>
      )}
      {!onViewChange && <div className={BODY_STYLES}>{list}</div>}
    </section>
  );
}
