"use client";

import { X } from "lucide-react";
import { useRef } from "react";

import { IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";

import { type FileTypeFilter, fileTypeOptions, type SortOrder, sortOptions } from "../utils/filter-documents";

export type LibraryViewName = "shelf" | "stacks";

export const LIBRARY_VIEW_ID = "library-view";

const viewTabs: { id: LibraryViewName; label: string }[] = [
  { id: "shelf", label: "shelf" },
  { id: "stacks", label: "stacks" },
];

const toolbarSelectStyles = "rounded-full bg-transparent px-4";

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
  const searchRef = useRef<HTMLInputElement>(null);
  const hasSearch = search !== "";

  function clearSearch() {
    onSearchChange("");
    searchRef.current?.focus();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-48 flex-1">
        <Input
          ref={searchRef}
          type="search"
          aria-label="Search documents"
          placeholder="Search documents"
          className="rounded-full bg-transparent pr-9 pl-4 focus-visible:border-line [&::-webkit-search-cancel-button]:appearance-none"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
        />
        {hasSearch && (
          <IconButton label="Clear search" size="sm" className="absolute top-0.5 right-0.5" onClick={clearSearch}>
            <X />
          </IconButton>
        )}
      </div>
      <Select
        label="Sort documents"
        options={sortOptions}
        value={sortOrder}
        onChange={onSortOrderChange}
        className={toolbarSelectStyles}
      />
      <Select
        label="File type"
        options={fileTypeOptions}
        value={fileType}
        onChange={onFileTypeChange}
        className={toolbarSelectStyles}
      />
      <Tabs
        variant="pill"
        label="Library view"
        idPrefix={LIBRARY_VIEW_ID}
        tabs={viewTabs}
        activeTab={view}
        onChange={onViewChange}
        className="ml-auto"
      />
    </div>
  );
}
