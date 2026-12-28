"use client";

import { useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { TabPanel } from "@/components/ui/tabs";
import { useCourses } from "@/features/courses/api/get-courses";
import { useDocuments } from "@/features/library/api/get-documents";
import { LIBRARY_VIEW_ID, LibraryToolbar } from "@/features/library/components/library-toolbar";
import { MAX_FILE_MEGABYTES } from "@/features/library/components/upload-form";
import { type FileTypeFilter, filterAndSort, type SortOrder } from "@/features/library/utils/filter-documents";

import { scopeToCourse } from "./course-scope";
import { LibraryFilters } from "./library-filters";
import { ListView } from "./list-view";
import { buildShelfRows } from "./shelf-rows";
import { ShelfView } from "./shelf-view";
import { buildStacks } from "./stack-rows";
import { StacksView } from "./stacks-view";
import { useSavedView } from "./use-saved-view";

export function LibraryView() {
  const documentsQuery = useDocuments();
  const coursesQuery = useCourses();
  const [view, setView] = useSavedView();
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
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
  let count = countLabel(visibleDocuments.length, "document");
  let hasMatches = visibleDocuments.length > 0;
  if (view === "stacks") {
    count = countLabel(stacks.length, "course");
    hasMatches = stacks.length > 0 || !coursesQuery.data;
  }

  return (
    <div className="flex flex-col gap-4">
      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        view={view}
        onViewChange={setView}
      />
      <LibraryFilters
        documents={allDocuments}
        courses={courses}
        fileType={fileType}
        onFileTypeChange={setFileType}
        courseFilter={courseFilter}
        onCourseFilterChange={setCourseFilter}
      />
      {!coursesQuery.data && <LoadError message="Couldn’t load your courses." onRetry={coursesQuery.refetch} />}
      <p className="font-mono text-xs text-fg-muted tabular-nums">{count}</p>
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

function countLabel(count: number, noun: string) {
  if (count === 1) {
    return `1 ${noun}`;
  }
  return `${count} ${noun}s`;
}
