"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { Keycap } from "@/components/ui/keycap";
import type { DocumentSection } from "@/types/api";
import { cn } from "@/utils/cn";
import { pageKeycapLabel } from "@/utils/locations";

import { findCurrentPath } from "../utils/current-section";

const ROW_STYLES =
  "relative flex min-w-0 flex-1 items-center gap-2 rounded-control p-1.5 text-left text-sm text-fg-secondary";
const ROW_HOVER = "transition-colors duration-150 ease-out hover:bg-hover hover:text-fg";
const CURRENT_BAR =
  "bg-active text-fg before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent";

type ChapterListProps = {
  sections: DocumentSection[];
  currentPage: number;
  onSelect: (page: number) => void;
};

type TreeState = {
  expanded: Set<string>;
  toggle: (id: string) => void;
  currentId: string | null;
  currentRow: RefObject<HTMLButtonElement | null>;
  onSelect: (page: number) => void;
};

export function ChapterList({ sections, currentPage, onSelect }: ChapterListProps) {
  const path = findCurrentPath(sections, currentPage);
  const currentId = path.at(-1) ?? null;
  const ancestorIds = path.slice(0, -1);
  const [expanded, setExpanded] = useState(() => new Set([...sections.map((section) => section.id), ...ancestorIds]));
  const [shownCurrentId, setShownCurrentId] = useState(currentId);
  const currentRow = useRef<HTMLButtonElement>(null);

  if (currentId !== shownCurrentId) {
    setShownCurrentId(currentId);
    setExpanded((previous) => new Set([...previous, ...ancestorIds]));
  }

  useEffect(() => {
    currentRow.current?.scrollIntoView?.({ block: "nearest" });
  }, [currentId]);

  function toggle(id: string) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  const tree: TreeState = { expanded, toggle, currentId, currentRow, onSelect };

  return (
    <nav aria-label="Chapters" className="px-3 sm:px-4">
      <ChapterItems sections={sections} tree={tree} />
    </nav>
  );
}

function ChapterItems({ sections, tree }: { sections: DocumentSection[]; tree: TreeState }) {
  return (
    <ul className="flex min-w-0 flex-col gap-0.5">
      {sections.map((section) => (
        <ChapterItem key={section.id} section={section} tree={tree} />
      ))}
    </ul>
  );
}

function ChapterItem({ section, tree }: { section: DocumentSection; tree: TreeState }) {
  const hasChildren = section.children.length > 0;
  const isExpanded = hasChildren && tree.expanded.has(section.id);
  const isCurrent = section.id === tree.currentId;
  let currentRow = undefined;
  if (isCurrent) {
    currentRow = tree.currentRow;
  }

  return (
    <li className="min-w-0">
      <div className="flex min-w-0 items-center gap-0.5">
        <ChapterToggle section={section} isExpanded={isExpanded} hasChildren={hasChildren} onToggle={tree.toggle} />
        <button
          ref={currentRow}
          type="button"
          aria-current={isCurrent ? "true" : undefined}
          aria-label={`${section.title}, page ${section.start_page}`}
          title={section.title}
          onClick={() => tree.onSelect(section.start_page)}
          className={cn(ROW_STYLES, ROW_HOVER, isCurrent && CURRENT_BAR)}
        >
          <span className="min-w-0 flex-1 truncate">{section.title}</span>
          <Keycap>{pageKeycapLabel({ kind: "pdf", page: section.start_page })}</Keycap>
        </button>
      </div>
      {isExpanded && (
        <div className="ps-4">
          <ChapterItems sections={section.children} tree={tree} />
        </div>
      )}
    </li>
  );
}

type ChapterToggleProps = {
  section: DocumentSection;
  isExpanded: boolean;
  hasChildren: boolean;
  onToggle: (id: string) => void;
};

function ChapterToggle({ section, isExpanded, hasChildren, onToggle }: ChapterToggleProps) {
  if (!hasChildren) {
    return (
      <IconButton label="" size="sm" aria-hidden="true" tabIndex={-1} disabled className="invisible">
        <ChevronRight />
      </IconButton>
    );
  }

  let label = `Expand ${section.title}`;
  let icon = <ChevronRight />;
  if (isExpanded) {
    label = `Collapse ${section.title}`;
    icon = <ChevronDown />;
  }

  return (
    <IconButton label={label} size="sm" aria-expanded={isExpanded} onClick={() => onToggle(section.id)}>
      {icon}
    </IconButton>
  );
}
