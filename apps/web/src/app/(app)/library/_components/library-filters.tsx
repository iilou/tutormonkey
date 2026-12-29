"use client";

import { FileText, FolderOpen, Inbox, Presentation } from "lucide-react";
import type { ReactNode } from "react";

import { FilterChips, type FilterGroup } from "@/components/ui/filter-chips";
import { fileTypeIds, fileTypes as fileTypeConfigs } from "@/config/file-types";
import type { FileTypeFilter } from "@/features/library/utils/filter-documents";
import type { Course, DocumentMetadata, FileType } from "@/types/api";
import { sortCourses } from "@/utils/sort-courses";

const fileTypeIcons: Record<FileType, ReactNode> = {
  pdf: <FileText />,
  slides: <Presentation />,
};

const fileTypes = fileTypeIds.map((id) => ({ id, label: fileTypeConfigs[id].label, icon: fileTypeIcons[id] }));

type LibraryFiltersProps = {
  documents: DocumentMetadata[];
  courses: Course[];
  fileType: FileTypeFilter;
  onFileTypeChange: (fileType: FileTypeFilter) => void;
  courseFilter: string | null;
  onCourseFilterChange: (courseFilter: string | null) => void;
};

export function LibraryFilters({
  documents,
  courses,
  fileType,
  onFileTypeChange,
  courseFilter,
  onCourseFilterChange,
}: LibraryFiltersProps) {
  const typeChips = fileTypes.filter((type) => documents.some((document) => document.file_type === type.id));

  const courseChips = sortCourses(courses)
    .filter((course) => documents.some((document) => document.course_id === course.id))
    .map((course) => ({
      id: course.id,
      label: course.name,
      icon: course.is_unsorted ? <Inbox /> : <FolderOpen />,
    }));

  let selectedType: string | null = fileType;
  if (fileType === "all") {
    selectedType = null;
  }

  function selectType(chipId: string | null) {
    const chosenType = fileTypes.find((type) => type.id === chipId);
    onFileTypeChange(chosenType?.id ?? "all");
  }

  const groups: FilterGroup[] = [
    { id: "type", label: "File type", chips: typeChips, selected: selectedType, onSelect: selectType },
    { id: "course", label: "Course", chips: courseChips, selected: courseFilter, onSelect: onCourseFilterChange },
  ];

  return <FilterChips label="Filter documents" groups={groups} />;
}
