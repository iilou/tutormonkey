import { Button } from "@/components/ui/button";

import { describePlace, type OutlineRow } from "../utils/outline";

export function MoveNotice({ row, onUndo }: { row: OutlineRow | undefined; onUndo: () => void }) {
  if (!row) {
    return null;
  }
  return (
    <p role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-4 py-2 text-fg-secondary">
      <span className="min-w-0 wrap-anywhere">{describePlace("Moved", row)}</span>
      <Button size="sm" onClick={onUndo}>
        Undo
      </Button>
    </p>
  );
}
