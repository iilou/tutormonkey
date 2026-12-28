import { Plus } from "lucide-react";

import { Button, IconButton } from "@/components/ui/button";

import { findBranch, findRow } from "../utils/outline";
import { useNotesContext } from "./notes-context";

export function NewSectionButton({ hasText = false }: { hasText?: boolean }) {
  const { rows, editor, navigation } = useNotesContext();

  function start() {
    if (!editor.isOpen) {
      const selected = findRow(rows, navigation.selectedId);
      const last = selected ? findBranch(rows, selected.note.id).at(-1) : rows.at(-1);
      editor.startNew(last?.note.id ?? null, selected?.depth ?? 1);
    }
    navigation.showReading();
  }

  if (hasText) {
    return (
      <Button size="sm" onClick={start}>
        <Plus />
        New section
      </Button>
    );
  }
  return (
    <IconButton label="New section" variant="secondary" size="md" onClick={start}>
      <Plus />
    </IconButton>
  );
}
