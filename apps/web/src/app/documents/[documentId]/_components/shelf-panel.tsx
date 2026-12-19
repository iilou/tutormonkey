"use client";

import { X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { IconButton } from "@/components/ui/button";
import { type TabItem, TabPanel, Tabs } from "@/components/ui/tabs";
import { CourseShelf } from "@/features/courses/components/course-shelf";
import { useDocument } from "@/features/library/api/get-document";
import { useSetCurrentCourse } from "@/features/library/api/set-current-course";

const TAB_PREFIX = "shelf";
const TABS: TabItem<"Shelf">[] = [{ id: "Shelf", label: "shelf" }];

let lastScrollTop = 0;

export function ShelfPanel({ documentId, onClose }: { documentId: string; onClose: () => void }) {
  const documentQuery = useDocument({ documentId });
  const setCurrentCourse = useSetCurrentCourse();
  const scrollArea = useRef<HTMLDivElement>(null);
  const currentCourseId = documentQuery.data?.current_course_id ?? null;

  useLayoutEffect(() => {
    if (scrollArea.current) {
      scrollArea.current.scrollTop = lastScrollTop;
    }
  }, []);

  function rememberScroll() {
    lastScrollTop = scrollArea.current?.scrollTop ?? 0;
  }

  function pinCourse(courseId: string | null) {
    setCurrentCourse.mutate({ documentId, courseId });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-3 sm:px-4">
        <Tabs variant="pill" label="Shelf" idPrefix={TAB_PREFIX} tabs={TABS} activeTab="Shelf" onChange={() => {}} />
        <IconButton label="Close shelf panel" size="sm" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <TabPanel
        ref={scrollArea}
        idPrefix={TAB_PREFIX}
        tab="Shelf"
        activeTab="Shelf"
        onScroll={rememberScroll}
        className="min-h-0 flex-1 overflow-auto pb-6"
      >
        {setCurrentCourse.isError && (
          <Alert variant="destructive" className="mx-4 mt-3 sm:mx-6">
            <AlertDescription>Couldn’t save the current course.</AlertDescription>
          </Alert>
        )}
        <CourseShelf documentId={documentId} currentCourseId={currentCourseId} onPinCourse={pinCourse} />
      </TabPanel>
    </div>
  );
}
