"use client";

import { ControlTray, ControlTrayDivider } from "@/components/ui/control-tray";
import { SearchField } from "@/components/ui/search-field";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";

import { type FileTypeFilter, fileTypeOptions, type SortOrder, sortOptions } from "../utils/filter-documents";

export type LibraryViewName = "shelf" | "stacks";

export const LIBRARY_VIEW_ID = "library-view";

const viewTabs: { id: LibraryViewName; label: string }[] = [
  { id: "shelf", label: "shelf" },
  { id: "stacks", label: "stacks" },
];

type LibraryToolbarProps = {
  search: string;
  onSearchChange: (search: string) => void;
  sortOrder: SortOrder;
  onSortOrderChange: (sortOrder: SortOrder) => void;
  fileType: FileTypeFilter;
  onFileTypeChange: (fileType: FileTypeFilter) => void;
  view: LibraryViewName;
  onViewChange: (view: LibraryViewName) => void;
};

export function LibraryToolbar({
  search,
  onSearchChange,
  sortOrder,
  onSortOrderChange,
  fileType,
  onFileTypeChange,
  view,
  onViewChange,
}: LibraryToolbarProps) {
  return (
    <ControlTray className="flex-wrap">
      <SearchField label="Search documents" value={search} onChange={onSearchChange} className="min-w-48 flex-1" />
      <ControlTrayDivider className="max-sm:hidden" />
      <Select
        label="Sort documents"
        variant="ghost"
        prefix="sort"
        options={sortOptions}
        value={sortOrder}
        onChange={onSortOrderChange}
      />
      <Select
        label="File type"
        variant="ghost"
        prefix="type"
        options={fileTypeOptions}
        value={fileType}
        onChange={onFileTypeChange}
      />
      <ControlTrayDivider className="max-sm:hidden" />
      <Tabs
        variant="pill"
        label="Library view"
        idPrefix={LIBRARY_VIEW_ID}
        tabs={viewTabs}
        activeTab={view}
        onChange={onViewChange}
        className="ml-auto sm:ml-0"
      />
    </ControlTray>
  );
}
