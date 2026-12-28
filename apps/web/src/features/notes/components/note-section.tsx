import { memo, type ReactNode } from "react";

import { MarkdownContent } from "@/components/ui/markdown-content";
import { cn } from "@/utils/cn";

import { useFocusAfter } from "../hooks/use-focus-after";
import type { OutlineRow } from "../utils/outline";
import { gapAbove, headingFor } from "./heading-styles";
import { PageLinks } from "./page-links";
import { SectionMenu } from "./section-menu";
import { SHOWN_ON_USE } from "./shown-on-use";

type NoteSectionProps = {
  row: OutlineRow;
  isFirst: boolean;
  fillsPanel: boolean;
  isSeen: boolean;
  isLocked: boolean;
  openDocumentId: string;
  editForm?: ReactNode;
};

export const NoteSection = memo(function NoteSection({
  row,
  isFirst,
  fillsPanel,
  isSeen,
  isLocked,
  openDocumentId,
  editForm,
}: NoteSectionProps) {
  const { note, depth } = row;
  const isEditing = editForm !== undefined;
  const heading = useFocusAfter<HTMLHeadingElement>(isEditing);
  const { tag: Heading, style } = headingFor(depth);
  const hasText = !isEditing && note.content !== "";

  return (
    <section
      data-note-id={note.id}
      aria-label={note.title}
      className={cn("group flex flex-col gap-1 pb-1", isFirst ? "pt-3" : gapAbove(depth), fillsPanel && "min-h-full")}
    >
      {!isEditing && (
        <div className="flex min-h-7 items-start gap-2">
          <Heading
            ref={heading}
            tabIndex={-1}
            className={cn("min-w-0 flex-1 font-medium tracking-[-0.01em] wrap-anywhere outline-none", style)}
          >
            {note.title}
          </Heading>
          {isSeen && <SectionMenu row={row} isDisabled={isLocked} className={cn("size-7 px-0", SHOWN_ON_USE)} />}
        </div>
      )}
      {note.page_links.length > 0 && <PageLinks note={note} />}
      {editForm}
      {hasText && isSeen && (
        <MarkdownContent content={note.content} citations={note.citations} currentDocumentId={openDocumentId} />
      )}
      {hasText && !isSeen && <p className="text-sm whitespace-pre-wrap wrap-anywhere">{note.content}</p>}
    </section>
  );
});
