import { List } from "lucide-react";
import { Fragment } from "react";

import { cn } from "@/utils/cn";

import { useReadingScroll } from "../hooks/use-reading-scroll";
import { useSeenSections } from "../hooks/use-seen-sections";
import { findLevelChanges, findNewPlaces } from "../utils/heading-levels";
import { findBranch, findRow, formatPath, type OutlineRow } from "../utils/outline";
import { gapAbove } from "./heading-styles";
import { NewSectionButton } from "./new-section-button";
import { NoteForm } from "./note-form";
import { NoteSection } from "./note-section";
import { useNotesContext } from "./notes-context";

export function NotesDocument() {
  const { rows, editor, navigation, isSplit, openDocumentId } = useNotesContext();
  const noteIds = rows.map((row) => row.note.id);
  const { area, trackScroll } = useReadingScroll({
    navigation,
    noteIds,
    isPaused: editor.isNew,
  });
  const seenIds = useSeenSections({ area, noteIds, startId: navigation.selectedId });
  const newPlaces = findNewPlaces(rows, editor.anchorId);
  const newPlace = newPlaces.find((place) => place.level === editor.level) ?? newPlaces[0];
  const lastBeforeForm = findLastBeforeForm(rows, newPlace.afterId ?? newPlace.parentId);
  const form = editor.isNew && (
    <div className={cn("pb-1", rows.length > 0 ? gapAbove(newPlace.level) : "pt-3")}>
      <NoteForm
        label="New section"
        editor={editor}
        possibleLevels={newPlaces.map((place) => place.level)}
        onSave={() => editor.saveNew(newPlace)}
      />
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {!isSplit && <ReadingBar path={findRow(rows, navigation.selectedId)?.path ?? []} />}
      <div ref={area} onScroll={trackScroll} className="relative min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {rows.map((row, index) => (
          <Fragment key={row.note.id}>
            <NoteSection
              row={row}
              isFirst={index === 0}
              fillsPanel={!editor.isNew && index === rows.length - 1}
              isSeen={seenIds.has(row.note.id)}
              isLocked={editor.isOpen}
              openDocumentId={openDocumentId}
              editForm={row.note.id === editor.editedId ? <EditForm row={row} /> : undefined}
            />
            {row === lastBeforeForm && form}
          </Fragment>
        ))}
        {!lastBeforeForm && form}
      </div>
    </div>
  );
}

function EditForm({ row }: { row: OutlineRow }) {
  const { rows, editor } = useNotesContext();
  const { id, title } = row.note;
  const levelChanges = findLevelChanges(rows, id);

  return (
    <NoteForm
      label={`Edit ${title}`}
      editor={editor}
      possibleLevels={levelChanges.map((place) => place.depth)}
      onSave={() => editor.saveEdit(id, levelChanges.find((place) => place.depth === editor.level))}
    />
  );
}

function ReadingBar({ path }: { path: string[] }) {
  const { navigation } = useNotesContext();
  const label = formatPath(path) || "Outline";

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 pb-2">
      <button
        type="button"
        title={label}
        aria-label={`Back to outline from ${label}`}
        onClick={navigation.showOutline}
        className="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-control px-2 text-left text-sm text-fg-secondary transition-colors duration-150 ease-out hover:bg-hover hover:text-fg"
      >
        <List aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{label}</span>
      </button>
      <NewSectionButton />
    </div>
  );
}

function findLastBeforeForm(rows: OutlineRow[], anchorId: string | null) {
  if (anchorId === null) {
    return undefined;
  }
  return findBranch(rows, anchorId).at(-1);
}
