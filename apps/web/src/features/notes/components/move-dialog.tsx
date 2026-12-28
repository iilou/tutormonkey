import { useState } from "react";

import { Modal } from "@/components/ui/modal";
import { SearchField } from "@/components/ui/search-field";

import { INDENT } from "../hooks/use-outline-drag";
import { findPossibleParents, findRow, type OutlineRow, type Place, searchOutline } from "../utils/outline";

const TARGET_STYLES =
  "w-full cursor-pointer truncate rounded-control p-2 text-left text-sm text-fg-secondary transition-colors duration-150 ease-out hover:bg-hover hover:text-fg";

type MoveDialogProps = {
  rows: OutlineRow[];
  noteId: string;
  onMove: (noteId: string, place: Place) => void;
  onClose: () => void;
};

export function MoveDialog({ rows, noteId, onMove, onClose }: MoveDialogProps) {
  const [query, setQuery] = useState("");
  const title = findRow(rows, noteId)?.note.title ?? "section";
  const targets = searchOutline(findPossibleParents(rows, noteId), query);
  const isSearching = query.trim() !== "";

  function moveInside(parentId: string | null) {
    onClose();
    onMove(noteId, { parentId, beforeId: null });
  }

  return (
    <Modal open onClose={onClose} title={`Move “${title}” to`}>
      <div className="flex flex-col gap-2">
        <SearchField label="Find a section" variant="field" value={query} onChange={setQuery} />
        <ul role="list" className="-mx-2 max-h-72 overflow-y-auto">
          {!isSearching && (
            <li>
              <button type="button" className={TARGET_STYLES} onClick={() => moveInside(null)}>
                Top level
              </button>
            </li>
          )}
          {targets.map(({ note, depth }) => (
            <li key={note.id} style={{ paddingLeft: isSearching ? 0 : (depth - 1) * INDENT }}>
              <button type="button" title={note.title} className={TARGET_STYLES} onClick={() => moveInside(note.id)}>
                {note.title}
              </button>
            </li>
          ))}
        </ul>
        {isSearching && targets.length === 0 && <p role="status">No section it can go inside matches.</p>}
      </div>
    </Modal>
  );
}
