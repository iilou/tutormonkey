"use client";

import { ArrowDownAZ, ArrowUpDown, CalendarArrowDown, CalendarArrowUp, Layers, LayoutGrid, List } from "lucide-react";
import type { ReactNode } from "react";

import { SearchField } from "@/components/ui/search-field";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";

import { type SortOrder, sortOptions } from "../utils/filter-documents";

export type LibraryViewName = "shelf" | "list" | "stacks";

export const LIBRARY_VIEW_ID = "library-view";

const viewTabs: { id: LibraryViewName; label: string; icon: ReactNode }[] = [
  { id: "shelf", label: "Shelf", icon: <LayoutGrid /> },
  { id: "list", label: "List", icon: <List /> },
  { id: "stacks", label: "Stacks", icon: <Layers /> },
];

const sortIcons: Record<SortOrder, ReactNode> = {
  newest: <CalendarArrowDown />,
  oldest: <CalendarArrowUp />,
  name: <ArrowDownAZ />,
};

const sortChoices = sortOptions.map((option) => ({ ...option, icon: sortIcons[option.value] }));

type LibraryToolbarProps = {
  search: string;
  onSearchChange: (search: string) => void;
  sortOrder: SortOrder;
  onSortOrderChange: (sortOrder: SortOrder) => void;
  view: LibraryViewName;
  onViewChange: (view: LibraryViewName) => void;
};

export function LibraryToolbar({
  search,
  onSearchChange,
  sortOrder,
  onSortOrderChange,
  view,
  onViewChange,
}: LibraryToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tabs
        variant="segmented"
        label="Library view"
        idPrefix={LIBRARY_VIEW_ID}
        tabs={viewTabs}
        activeTab={view}
        onChange={onViewChange}
        className="max-sm:w-full max-sm:[&>button]:flex-1 max-sm:[&>button]:justify-center"
      />
      <SearchField
        label="Search documents"
        variant="container"
        value={search}
        onChange={onSearchChange}
        className="max-sm:w-full sm:ml-auto sm:min-w-48 sm:max-w-72 sm:flex-1"
      />
      <Select
        label="Sort documents"
        variant="container"
        prefix="Sort"
        icon={<ArrowUpDown />}
        options={sortChoices}
        value={sortOrder}
        onChange={onSortOrderChange}
        className="max-sm:w-full max-sm:justify-start max-sm:[&>svg]:ml-auto"
      />
    </div>
  );
}
