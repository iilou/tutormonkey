import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  type Modifier,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useId, useState } from "react";

import type { DocumentMetadata } from "@/types/api";

import { SortableDocumentRow } from "./sortable-document-row";

const DRAG_START_DISTANCE = 4;

const keepVertical: Modifier = ({ transform }) => ({ ...transform, x: 0 });

type DocumentListProps = {
  documents: DocumentMetadata[];
  isRemoving: boolean;
  onReorder: (documentIds: string[]) => void;
  onRemove?: (documentId: string) => void;
};

export function DocumentList({ documents, isRemoving, onReorder, onRemove }: DocumentListProps) {
  const contextId = useId();
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const documentIds = documents.map((document) => document.id);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_START_DISTANCE } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function finishDrag({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) {
      return;
    }
    const from = documentIds.indexOf(String(active.id));
    const to = documentIds.indexOf(String(over.id));
    onReorder(arrayMove(documentIds, from, to));
  }

  function toggle(documentId: string) {
    setOpenDocumentId((current) => (current === documentId ? null : documentId));
  }

  return (
    <DndContext
      id={contextId}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[keepVertical]}
      accessibility={{ announcements: describeDrag(documents) }}
      onDragEnd={finishDrag}
    >
      <SortableContext items={documentIds} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-2">
          {documents.map((document, index) => (
            <SortableDocumentRow
              key={document.id}
              document={document}
              position={index + 1}
              isOpen={document.id === openDocumentId}
              isRemoving={isRemoving}
              onOpenChange={() => toggle(document.id)}
              onRemove={onRemove && (() => onRemove(document.id))}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function describeDrag(documents: DocumentMetadata[]): Announcements {
  function nameOf(id: UniqueIdentifier) {
    return documents.find((document) => document.id === id)?.display_name ?? "Document";
  }

  function positionOf(id: UniqueIdentifier) {
    return documents.findIndex((document) => document.id === id) + 1;
  }

  return {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}, position ${positionOf(active.id)}.`,
    onDragOver: ({ active, over }) => {
      const target = over ?? active;
      return `${nameOf(active.id)} is over position ${positionOf(target.id)}.`;
    },
    onDragEnd: ({ active, over }) => {
      const target = over ?? active;
      return `${nameOf(active.id)} dropped at position ${positionOf(target.id)}.`;
    },
    onDragCancel: ({ active }) => `${nameOf(active.id)} went back to position ${positionOf(active.id)}.`,
  };
}
