"use client";

import { Files, GalleryHorizontalEnd, ListChecks } from "lucide-react";

import { type TabItem, Tabs } from "@/components/ui/tabs";

export type CourseSection = "documents" | "flashcards" | "quizzes";

export const COURSE_SECTION_ID = "course-section";

type CourseSectionTabsProps = {
  documentCount: number;
  activeSection: CourseSection;
  onChange: (section: CourseSection) => void;
};

export function CourseSectionTabs({ documentCount, activeSection, onChange }: CourseSectionTabsProps) {
  const tabs: TabItem<CourseSection>[] = [
    { id: "documents", label: "Documents", badge: documentCount, icon: <Files aria-hidden="true" /> },
    { id: "flashcards", label: "Flashcards", badge: "soon", icon: <GalleryHorizontalEnd aria-hidden="true" /> },
    { id: "quizzes", label: "Quizzes", badge: "soon", icon: <ListChecks aria-hidden="true" /> },
  ];

  return (
    <Tabs
      variant="tile"
      label="Course sections"
      idPrefix={COURSE_SECTION_ID}
      tabs={tabs}
      activeTab={activeSection}
      onChange={onChange}
    />
  );
}
