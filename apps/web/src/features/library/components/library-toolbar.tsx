"use client";

import { Surface, SurfaceDivider } from "@/components/ui/surface";
import { SearchField } from "@/components/ui/search-field";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";

import { type FileTypeFilter, fileTypeOptions, type SortOrder, sortOptions } from "../utils/filter-documents";

export type LibraryViewName = "shelf" | "stacks";

export const LIBRARY_VIEW_ID = "library-view";

const viewTabs: { id: LibraryViewName; label: string }[] = [
  { id: "shelf", label: "Shelf" },
  { id: "stacks", label: "Stacks" },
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
    <Surface isRow padding="xs" className="flex-wrap">
      <SearchField label="Search documents" value={search} onChange={onSearchChange} className="min-w-48 flex-1" />
      <SurfaceDivider className="max-sm:hidden" />
      <Select
        label="Sort documents"
        variant="ghost"
        prefix="Sort"
        options={sortOptions}
        value={sortOrder}
        onChange={onSortOrderChange}
      />
      <Select
        label="File type"
        variant="ghost"
        prefix="Type"
        options={fileTypeOptions}
        value={fileType}
        onChange={onFileTypeChange}
      />
      <SurfaceDivider className="max-sm:hidden" />
      <Tabs
        variant="segmented"
        label="Library view"
        idPrefix={LIBRARY_VIEW_ID}
        tabs={viewTabs}
        activeTab={view}
        onChange={onViewChange}
        className="ml-auto sm:ml-0"
      />
    </Surface>
  );
}
