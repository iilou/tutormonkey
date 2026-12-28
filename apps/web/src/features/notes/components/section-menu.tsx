import { CornerDownRight, FileSymlink, Link2, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import { Menu, type MenuItem } from "@/components/ui/menu";

import { MAX_DEPTH, type OutlineRow } from "../utils/outline";
import { useSectionActionsContext } from "./section-actions";

type SectionMenuProps = { row: OutlineRow; isDisabled: boolean; className?: string };

export function SectionMenu({ row, isDisabled, className }: SectionMenuProps) {
  const { edit, addInside, openDialog } = useSectionActionsContext();
  const { note, depth } = row;

  const items: MenuItem[] = [
    { label: "Edit", icon: <Pencil />, onSelect: () => edit(row) },
    { label: "Link page", icon: <Link2 />, onSelect: () => openDialog({ kind: "link", noteId: note.id }) },
    { label: "Move to…", icon: <FileSymlink />, onSelect: () => openDialog({ kind: "move", noteId: note.id }) },
  ];
  if (depth < MAX_DEPTH) {
    items.splice(1, 0, {
      label: "Add section inside",
      icon: <CornerDownRight />,
      onSelect: () => addInside(row),
    });
  }
  items.push({
    label: "Delete",
    icon: <Trash2 />,
    danger: true,
    startsGroup: true,
    onSelect: () => openDialog({ kind: "delete", noteId: note.id }),
  });

  return (
    <Menu
      trigger={<MoreHorizontal />}
      triggerLabel={`Actions for ${note.title}`}
      items={items}
      align="end"
      disabled={isDisabled}
      className={className}
    />
  );
}
