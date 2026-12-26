"use client";

import { X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { IconButton } from "@/components/ui/button";
import { type TabItem, TabPanel, Tabs } from "@/components/ui/tabs";
import { fileTypes } from "@/config/file-types";
import { CourseShelf } from "@/features/courses/components/course-shelf";
import { useSections } from "@/features/reader/api/get-sections";
import { ChapterList } from "@/features/reader/components/chapter-list";
import type { FileType } from "@/types/api";

import { type ShelfTab, useShelfTab } from "./use-shelf-tab";

const TAB_PREFIX = "shelf";
const SHELF_TAB: TabItem<ShelfTab> = { id: "Shelf", label: "Shelf" };
const CHAPTERS_TAB: TabItem<ShelfTab> = { id: "Chapters", label: "Chapters" };

const lastScrollTops: Record<ShelfTab, number> = { Shelf: 0, Chapters: 0 };

type ShelfPanelProps = {
  documentId: string;
  fileType: FileType | null;
  currentPage: number;
  onGoToPage: (page: number) => void;
  onClose: () => void;
};

export function ShelfPanel({ documentId, fileType, currentPage, onGoToPage, onClose }: ShelfPanelProps) {
  const canHaveChapters = fileType !== null && fileTypes[fileType].hasChapters;
  const sectionsQuery = useSections(documentId, { enabled: canHaveChapters });
  const sections = sectionsQuery.data ?? [];
  const hasChapters = canHaveChapters && sections.length > 0;
  const { activeTab, selectTab } = useShelfTab(hasChapters);
  const scrollArea = useRef<HTMLDivElement>(null);

  let tabs = [SHELF_TAB];
  if (hasChapters) {
    tabs = [SHELF_TAB, CHAPTERS_TAB];
  }

  useLayoutEffect(() => {
    if (scrollArea.current) {
      scrollArea.current.scrollTop = lastScrollTops[activeTab];
    }
  }, [activeTab]);

  function rememberScroll() {
    lastScrollTops[activeTab] = scrollArea.current?.scrollTop ?? 0;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-3 sm:px-4">
        <Tabs
          variant="segmented"
          isCompact
          label="Shelf tools"
          idPrefix={TAB_PREFIX}
          tabs={tabs}
          activeTab={activeTab}
          onChange={selectTab}
        />
        <IconButton label="Close shelf panel" size="sm" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <TabPanel
        key={activeTab}
        ref={scrollArea}
        idPrefix={TAB_PREFIX}
        tab={activeTab}
        activeTab={activeTab}
        onScroll={rememberScroll}
        className="min-h-0 flex-1 overflow-auto pb-6"
      >
        {activeTab === "Chapters" && (
          <ChapterList key={documentId} sections={sections} currentPage={currentPage} onSelect={onGoToPage} />
        )}
        {activeTab === "Shelf" && <CourseShelf documentId={documentId} />}
      </TabPanel>
    </div>
  );
}
