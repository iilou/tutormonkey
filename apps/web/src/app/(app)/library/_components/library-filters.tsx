"use client";

import { X } from "lucide-react";

import { ExpandingSearch } from "@/components/ui/expanding-search";
import { type FilterGroup, FilterPanel } from "@/components/ui/filter-panel";
import { fileTypeIds, fileTypes as fileTypeConfigs } from "@/config/file-types";
import { type FileTypeFilter, type SortOrder, sortOptions } from "@/features/library/utils/filter-documents";
import type { Course, DocumentMetadata } from "@/types/api";
import { sortCourses } from "@/utils/sort-courses";

type LibraryFiltersProps = {
  documents: DocumentMetadata[];
  courses: Course[];
  search: string;
  onSearchChange: (search: string) => void;
  sortOrder: SortOrder;
  onSortOrderChange: (sortOrder: SortOrder) => void;
  fileType: FileTypeFilter;
  onFileTypeChange: (fileType: FileTypeFilter) => void;
  courseFilter: string | null;
  onCourseFilterChange: (courseFilter: string | null) => void;
};

export function LibraryFilters({
  documents,
  courses,
  search,
  onSearchChange,
  sortOrder,
  onSortOrderChange,
  fileType,
  onFileTypeChange,
  courseFilter,
  onCourseFilterChange,
}: LibraryFiltersProps) {
  const typeOptions = fileTypeIds
    .filter((id) => documents.some((document) => document.file_type === id))
    .map((id) => ({ id, label: fileTypeConfigs[id].label }));
  const courseOptions = sortCourses(courses)
    .filter((course) => documents.some((document) => document.course_id === course.id))
    .map((course) => ({ id: course.id, label: course.name }));

  function selectSort(id: string) {
    const chosenSort = sortOptions.find((option) => option.value === id);
    if (chosenSort) {
      onSortOrderChange(chosenSort.value);
    }
  }

  function toggleType(id: string) {
    const chosenType = fileTypeIds.find((type) => type === id);
    if (!chosenType || chosenType === fileType) {
      onFileTypeChange("all");
      return;
    }
    onFileTypeChange(chosenType);
  }

  function toggleCourse(id: string) {
    if (id === courseFilter) {
      onCourseFilterChange(null);
      return;
    }
    onCourseFilterChange(id);
  }

  const groups: FilterGroup[] = [
    {
      id: "sort",
      label: "Sort",
      options: sortOptions.map((option) => ({ id: option.value, label: option.label })),
      selected: sortOrder,
      onSelect: selectSort,
    },
    { id: "type", label: "File type", options: typeOptions, selected: fileType, onSelect: toggleType },
    { id: "course", label: "Course", options: courseOptions, selected: courseFilter, onSelect: toggleCourse },
  ];

  const activeType = typeOptions.find((option) => option.id === fileType);
  const activeCourse = courseOptions.find((option) => option.id === courseFilter);
  const hasFilters = activeType !== undefined || activeCourse !== undefined;

  return (
    <>
      {hasFilters && (
        <div role="group" aria-label="Active filters" className="flex min-w-0 flex-wrap gap-1.5 max-sm:order-last max-sm:w-full">
          {activeType && <FilterTag label={activeType.label} onRemove={() => onFileTypeChange("all")} />}
          {activeCourse && <FilterTag label={activeCourse.label} onRemove={() => onCourseFilterChange(null)} />}
        </div>
      )}
      <ExpandingSearch label="Search documents" placeholder="Search" value={search} onChange={onSearchChange} />
      <FilterPanel label="Sort and filter" groups={groups} isFiltering={hasFilters} />
    </>
  );
}

function FilterTag({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Remove filter: ${label}`}
      onClick={onRemove}
      className="flex h-7 min-w-0 animate-soften-in cursor-pointer items-center gap-1.5 rounded-full bg-active pr-2 pl-3 text-xs text-fg transition-colors duration-150 hover:bg-raised"
    >
      <span className="max-w-40 truncate">{label}</span>
      <X aria-hidden="true" className="size-3 shrink-0 text-fg-muted" />
    </button>
  );
}
