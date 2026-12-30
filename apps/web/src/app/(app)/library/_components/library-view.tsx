"use client";

import { useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { TabPanel } from "@/components/ui/tabs";
import { useCourses } from "@/features/courses/api/get-courses";
import { useDocuments } from "@/features/library/api/get-documents";
import { LIBRARY_VIEW_ID, LibraryToolbar, libraryViews } from "@/features/library/components/library-toolbar";
import { MAX_FILE_MEGABYTES } from "@/features/library/components/upload-form";
import { type FileTypeFilter, filterAndSort, sortOptions } from "@/features/library/utils/filter-documents";

import { scopeToCourse } from "./course-scope";
import { LibraryFilters } from "./library-filters";
import { ListView } from "./list-view";
import { buildShelfRows } from "./shelf-rows";
import { ShelfView } from "./shelf-view";
import { buildStacks } from "./stack-rows";
import { StacksView } from "./stacks-view";
import { useSavedChoice } from "./use-saved-choice";

const savedView = { storageKey: "library-view", values: libraryViews, fallback: "shelf" } as const;
const savedSort = {
  storageKey: "library-sort",
  values: sortOptions.map((option) => option.value),
  fallback: "newest",
} as const;

export function LibraryView() {
  const documentsQuery = useDocuments();
  const coursesQuery = useCourses();
  const [view, setView] = useSavedChoice(savedView);
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useSavedChoice(savedSort);
  const [fileType, setFileType] = useState<FileTypeFilter>("all");
  const [courseFilter, setCourseFilter] = useState<string | null>(null);

  const isLoading = documentsQuery.isPending || coursesQuery.isPending;
  if (isLoading) {
    return (
      <p role="status" className="text-fg-muted">
        Loading library…
      </p>
    );
  }

  if (!documentsQuery.data) {
    return <LoadError message="Couldn’t load your library." onRetry={documentsQuery.refetch} />;
  }

  const allDocuments = documentsQuery.data;
  if (allDocuments.length === 0) {
    return <EmptyState title="Upload your first document" message={`PDF or PowerPoint, up to ${MAX_FILE_MEGABYTES} MB each.`} />;
  }

  const courses = coursesQuery.data ?? [];
  const scope = scopeToCourse(allDocuments, courses, courseFilter);
  const visibleDocuments = filterAndSort(scope.documents, search, fileType, sortOrder);
  const rows = buildShelfRows(visibleDocuments, scope.courses);
  const stacks = buildStacks(scope.documents, scope.courses, search, fileType, sortOrder);
  let hasMatches = visibleDocuments.length > 0;
  if (view === "stacks") {
    hasMatches = stacks.length > 0 || !coursesQuery.data;
  }

  return (
    <div className="flex flex-col gap-6">
      <LibraryToolbar view={view} onViewChange={setView}>
        <LibraryFilters
          documents={allDocuments}
          courses={courses}
          search={search}
          onSearchChange={setSearch}
          sortOrder={sortOrder}
          onSortOrderChange={setSortOrder}
          fileType={fileType}
          onFileTypeChange={setFileType}
          courseFilter={courseFilter}
          onCourseFilterChange={setCourseFilter}
        />
      </LibraryToolbar>
      {!coursesQuery.data && <LoadError message="Couldn’t load your courses." onRetry={coursesQuery.refetch} />}
      {!hasMatches && <EmptyState title="No matching documents" message="Try another search, or clear the filters." />}
      {hasMatches && (
        <TabPanel key={view} idPrefix={LIBRARY_VIEW_ID} tab={view} activeTab={view} className="animate-fade-in">
          {view === "shelf" && <ShelfView rows={rows} />}
          {view === "list" && <ListView documents={visibleDocuments} />}
          {view === "stacks" && <StacksView stacks={stacks} />}
        </TabPanel>
      )}
    </div>
  );
}
