"use client";

import { FileText, FolderOpen, Inbox, Presentation, Type } from "lucide-react";
import type { ReactNode } from "react";

import { FilterChips, type FilterGroup } from "@/components/ui/filter-chips";
import type { FileTypeFilter } from "@/features/library/utils/filter-documents";
import type { Course, DocumentMetadata, FileType } from "@/types/api";
import { sortByName } from "@/utils/sort-by-name";

import { countLoose } from "./course-scope";
import { LOOSE_ROW_ID, NOT_IN_A_COURSE } from "./shelf-rows";

const fileTypes: { id: FileType; label: string; icon: ReactNode }[] = [
  { id: "pdf", label: "PDF", icon: <FileText /> },
  { id: "slides", label: "Slides", icon: <Presentation /> },
  { id: "text", label: "Text", icon: <Type /> },
];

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
  const typeChips = fileTypes
    .map((type) => ({ ...type, count: documents.filter((document) => document.file_type === type.id).length }))
    .filter((chip) => chip.count > 0);

  const coursesWithDocuments = courses.filter((course) => course.documents.length > 0);
  const courseChips = sortByName(coursesWithDocuments, (course) => course.name).map((course) => ({
    id: course.id,
    label: course.name,
    count: course.documents.length,
    icon: <FolderOpen />,
  }));
  const looseCount = countLoose(documents, courses);
  if (looseCount > 0 && coursesWithDocuments.length > 0) {
    courseChips.push({ id: LOOSE_ROW_ID, label: NOT_IN_A_COURSE, count: looseCount, icon: <Inbox /> });
  }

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
