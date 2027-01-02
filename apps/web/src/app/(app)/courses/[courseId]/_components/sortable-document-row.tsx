import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, X } from "lucide-react";

import { Button, IconButton } from "@/components/ui/button";
import { DocumentDetails } from "@/features/library/components/document-details";
import { DocumentRow } from "@/features/library/components/document-row";
import { DocumentContents } from "@/features/reader/components/document-contents";
import { DownloadDocumentButton } from "@/features/reader/components/download-document-button";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";

type SortableDocumentRowProps = {
  document: DocumentMetadata;
  position: number;
  isOpen: boolean;
  isRemoving: boolean;
  onOpenChange: () => void;
  onRemove?: () => void;
};

export function SortableDocumentRow({
  document,
  position,
  isOpen,
  isRemoving,
  onOpenChange,
  onRemove,
}: SortableDocumentRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: document.id,
  });

  const gripAndNumber = (
    <>
      <IconButton
        {...attributes}
        {...listeners}
        ref={setActivatorNodeRef}
        label={`Reorder ${document.display_name}`}
        size="sm"
        className="pointer-events-auto cursor-grab touch-none active:cursor-grabbing"
      >
        <GripVertical />
      </IconButton>
      <span className="font-mono text-xs text-fg-secondary tabular-nums">{String(position).padStart(2, "0")}</span>
    </>
  );

  const removeButton = onRemove && (
    <Button variant="ghost" size="md" disabled={isRemoving} onClick={onRemove}>
      <X />
      Remove from course
    </Button>
  );

  return (
    <DocumentRow
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        isDragging && "z-20 border-line-strong bg-surface-elevated shadow-floating hover:bg-surface-elevated",
      )}
      document={document}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      leading={gripAndNumber}
    >
      <DocumentDetails
        document={document}
        contents={<DocumentContents document={document} />}
        downloadAction={<DownloadDocumentButton document={document} />}
        removeAction={removeButton}
      />
    </DocumentRow>
  );
}
