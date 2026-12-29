import type { ReactNode } from "react";

import { NotesWindow } from "./notes-window";
import type { DocumentNotes } from "./use-document-notes";

export function NotesOverReader({ notes, children }: { notes: DocumentNotes; children: ReactNode }) {
  if (notes.view === "full") {
    return (
      <section aria-label="Full notes" className="absolute inset-x-0 top-(--header-height,0px) bottom-0 z-10 bg-surface-elevated">
        {children}
      </section>
    );
  }
  return (
    <NotesWindow box={notes.box} onBoxChange={notes.changeBox} isFaded={notes.view === "faded"}>
      {children}
    </NotesWindow>
  );
}
