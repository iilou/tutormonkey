import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronRight, GripVertical } from "lucide-react";
import { memo } from "react";

import { IconButton } from "@/components/ui/button";
import { cn } from "@/utils/cn";

import { INDENT } from "../hooks/use-outline-drag";
import { formatPath, type OutlineRow as Row } from "../utils/outline";
import { SectionMenu } from "./section-menu";
import { SHOWN_ON_USE } from "./shown-on-use";

const ROW_STYLES =
  "relative flex min-w-0 flex-1 flex-col rounded-control p-1.5 text-left text-sm text-fg-secondary transition-colors duration-150 ease-out hover:bg-hover hover:text-fg";
const CURRENT_BAR =
  "bg-active text-fg before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-fg";

type OutlineRowProps = {
  row: Row;
  depth: number;
  isSelected: boolean;
  isCollapsed: boolean;
  isFound: boolean;
  isLocked: boolean;
  onOpen: (noteId: string) => void;
  onToggle: (noteId: string) => void;
};

export const OutlineRow = memo(function OutlineRow({ isSeen, ...props }: OutlineRowProps & { isSeen: boolean }) {
  if (isSeen) {
    return <SortableRow {...props} />;
  }
  return (
    <li data-note-id={props.row.note.id} data-depth={props.depth} style={{ paddingLeft: indentOf(props) }}>
      <div className="flex min-h-8 min-w-0 items-center">
        <RowTitle {...props} />
      </div>
    </li>
  );
});

function SortableRow(props: OutlineRowProps) {
  const { row, depth, isCollapsed, isFound, isLocked, onToggle } = props;
  const { note, hasChildren } = row;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: note.id,
    disabled: isFound,
  });
  const indent = indentOf(props);

  return (
    <li
      ref={setNodeRef}
      data-note-id={note.id}
      data-depth={depth}
      style={{ transform: CSS.Translate.toString(transform), transition, paddingLeft: indent }}
      className="group relative"
    >
      {isDragging && (
        <span
          aria-hidden="true"
          style={{ left: indent + INDENT }}
          className="absolute top-1/2 right-0 h-0.5 -translate-y-1/2 rounded-full bg-fg"
        />
      )}
      <div className={cn("flex min-w-0 items-center gap-0.5", isDragging && "opacity-0")}>
        {!isFound && (
          <IconButton
            {...attributes}
            {...listeners}
            ref={setActivatorNodeRef}
            label={`Move ${note.title}`}
            size="sm"
            className={cn("w-4 cursor-grab touch-none rounded-chip active:cursor-grabbing pointer-coarse:hidden", SHOWN_ON_USE)}
          >
            <GripVertical />
          </IconButton>
        )}
        {!isFound && (
          <RowToggle title={note.title} hasChildren={hasChildren} isCollapsed={isCollapsed} onToggle={() => onToggle(note.id)} />
        )}
        <RowTitle {...props} />
        <SectionMenu row={row} isDisabled={isLocked} className={cn("size-7 px-0", SHOWN_ON_USE)} />
      </div>
    </li>
  );
}

function RowTitle({ row, isSelected, isFound, onOpen }: OutlineRowProps) {
  const { note, path } = row;
  const parentPath = formatPath(path.slice(0, -1));

  return (
    <button
      type="button"
      title={note.title}
      aria-current={isSelected ? "true" : undefined}
      onClick={() => onOpen(note.id)}
      className={cn(ROW_STYLES, isSelected && CURRENT_BAR)}
    >
      <span className="w-full truncate">{note.title}</span>
      {isFound && parentPath && <span className="w-full truncate text-xs text-fg-muted">{parentPath}</span>}
    </button>
  );
}

function indentOf({ depth, isFound }: OutlineRowProps) {
  return isFound ? 0 : (depth - 1) * INDENT;
}

type RowToggleProps = { title: string; hasChildren: boolean; isCollapsed: boolean; onToggle: () => void };

function RowToggle({ title, hasChildren, isCollapsed, onToggle }: RowToggleProps) {
  if (!hasChildren) {
    return <span aria-hidden="true" className="w-5 shrink-0" />;
  }
  return (
    <IconButton
      label={`${isCollapsed ? "Expand" : "Collapse"} ${title}`}
      size="sm"
      className="w-5"
      aria-expanded={!isCollapsed}
      onClick={onToggle}
    >
      {isCollapsed ? <ChevronRight /> : <ChevronDown />}
    </IconButton>
  );
}
