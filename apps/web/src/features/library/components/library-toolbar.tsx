"use client";

import { Layers, LayoutGrid, List } from "lucide-react";
import type { ReactNode } from "react";

import { Tabs } from "@/components/ui/tabs";

export const libraryViews = ["shelf", "list", "stacks"] as const;

export type LibraryViewName = (typeof libraryViews)[number];

export const LIBRARY_VIEW_ID = "library-view";

const viewTabs: { id: LibraryViewName; label: string; icon: ReactNode }[] = [
  { id: "shelf", label: "Shelf", icon: <LayoutGrid /> },
  { id: "list", label: "List", icon: <List /> },
  { id: "stacks", label: "Stacks", icon: <Layers /> },
];

type LibraryToolbarProps = {
  view: LibraryViewName;
  onViewChange: (view: LibraryViewName) => void;
  children: ReactNode;
};

export function LibraryToolbar({ view, onViewChange, children }: LibraryToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Tabs
        variant="segmented"
        label="Library view"
        idPrefix={LIBRARY_VIEW_ID}
        tabs={viewTabs}
        activeTab={view}
        onChange={onViewChange}
        className="mr-auto max-sm:[&_svg]:hidden"
      />
      {children}
    </div>
  );
}
