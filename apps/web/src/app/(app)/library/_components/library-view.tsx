"use client";

import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { TabPanel } from "@/components/ui/tabs";
import { useCourses } from "@/features/courses/api/get-courses";
import { useDocuments } from "@/features/library/api/get-documents";
import { LIBRARY_VIEW_ID, LibraryToolbar } from "@/features/library/components/library-toolbar";
import { type FileTypeFilter, filterAndSort, type SortOrder } from "@/features/library/utils/filter-documents";

import { scopeToCourse } from "./course-scope";
import { LibraryFilters } from "./library-filters";
import { ListView } from "./list-view";
import { buildShelfRows, LOOSE_ROW_ID } from "./shelf-rows";
import { shelfRowHeadingId, ShelfView } from "./shelf-view";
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

  if (documentsQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Couldn’t load your library.</AlertDescription>
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => documentsQuery.refetch()}>
          Try again
        </Button>
      </Alert>
    );
  }

  const allDocuments = documentsQuery.data;
  if (allDocuments.length === 0) {
    return <EmptyLibrary />;
  }

  const courses = coursesQuery.data ?? [];
  const scope = scopeToCourse(allDocuments, courses, courseFilter);
  const visibleDocuments = filterAndSort(scope.documents, search, fileType, sortOrder);
  const rows = buildShelfRows(visibleDocuments, scope.courses);
  const stacks = buildStacks(scope.documents, scope.courses, search, fileType, sortOrder);
  let count = countLabel(visibleDocuments.length, "document");
  let hasMatches = visibleDocuments.length > 0;
  if (view === "stacks") {
    const courseStacks = stacks.filter((stack) => stack.courseId);
    count = countLabel(courseStacks.length, "course");
    hasMatches = stacks.length > 0;
  }

  function showUncategorised() {
    setView("shelf");
    setCourseFilter(null);
    requestAnimationFrame(() => {
      const looseHeading = document.getElementById(shelfRowHeadingId(LOOSE_ROW_ID));
      looseHeading?.scrollIntoView({ block: "start" });
      looseHeading?.focus({ preventScroll: true });
    });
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
      {coursesQuery.isError && (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <AlertDescription>Couldn’t load your courses.</AlertDescription>
          <Button variant="secondary" size="sm" onClick={() => coursesQuery.refetch()}>
            Retry courses
          </Button>
        </Alert>
      )}
      <p className="font-mono text-xs text-fg-muted tabular-nums">{count}</p>
      {!hasMatches && <p className="text-fg-muted">No matching documents.</p>}
      {hasMatches && (
        <TabPanel key={view} idPrefix={LIBRARY_VIEW_ID} tab={view} activeTab={view} className="animate-fade-in">
          {view === "shelf" && <ShelfView rows={rows} />}
          {view === "list" && <ListView documents={visibleDocuments} />}
          {view === "stacks" && <StacksView stacks={stacks} onShowUncategorised={showUncategorised} />}
        </TabPanel>
      )}
    </div>
  );
}

function EmptyLibrary() {
  return (
    <Surface as="section" variant="paper" padding="xl" className="flex flex-col items-start gap-2">
      <h2 className="font-display text-xl font-light tracking-[-0.02em]">Upload your first document</h2>
      <p className="text-fg-muted">PDF, slides or text, up to 25 MB each.</p>
    </Surface>
  );
}

function countLabel(count: number, noun: string) {
  if (count === 1) {
    return `1 ${noun}`;
  }
  return `${count} ${noun}s`;
}
