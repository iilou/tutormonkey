"use client";

import { ArrowDownAZ, CalendarArrowDown, CalendarArrowUp, FileText, Heart, Presentation, Type } from "lucide-react";
import { useState } from "react";

import { Wordmark } from "@/components/layouts/wordmark";
import { Badge } from "@/components/ui/badge";
import { FilterChips } from "@/components/ui/filter-chips";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";

import { GallerySection } from "./gallery-section";

type ViewId = "shelf" | "stacks" | "courses" | "saved";

const viewTabs = [
  { id: "shelf" as const, label: "Shelf" },
  { id: "stacks" as const, label: "Stacks" },
  { id: "courses" as const, label: "Courses" },
  { id: "saved" as const, label: "Saved", icon: <Heart />, isSplit: true },
];

const sortOptions = [
  { value: "newest", label: "Newest uploaded", icon: <CalendarArrowDown /> },
  { value: "oldest", label: "Oldest uploaded", icon: <CalendarArrowUp /> },
  { value: "name", label: "Name A–Z", icon: <ArrowDownAZ /> },
] as const;

type SortId = (typeof sortOptions)[number]["value"];

export function ChromeGallery() {
  const [view, setView] = useState<ViewId>("shelf");
  const [sort, setSort] = useState<SortId>("newest");
  const [fileType, setFileType] = useState<string | null>(null);
  const [course, setCourse] = useState<string | null>("bio");

  return (
    <>
      <GallerySection number="07" title="Headline, badge and wordmark">
        <div className="flex flex-col items-start gap-3">
          <Wordmark />
          <Badge>12 documents · 3 chats this week</Badge>
          <p className="page-title">Your study library</p>
        </div>
      </GallerySection>

      <GallerySection number="08" title="Segmented tabs and select">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            variant="segmented"
            label="Gallery view"
            idPrefix="gallery-view"
            tabs={viewTabs}
            activeTab={view}
            onChange={setView}
          />
          <Select
            label="Sort documents"
            variant="container"
            prefix="Sort"
            icon={<ArrowDownAZ />}
            options={sortOptions}
            value={sort}
            onChange={setSort}
          />
        </div>
      </GallerySection>

      <GallerySection number="09" title="Filter chips">
        <FilterChips
          label="Filter documents"
          groups={[
            {
              id: "type",
              label: "File type",
              selected: fileType,
              onSelect: setFileType,
              chips: [
                { id: "pdf", label: "PDF", count: 8, icon: <FileText /> },
                { id: "slides", label: "Slides", count: 3, icon: <Presentation /> },
                { id: "text", label: "Text", count: 1, icon: <Type /> },
              ],
            },
            {
              id: "course",
              label: "Course",
              selected: course,
              onSelect: setCourse,
              chips: [
                { id: "bio", label: "Biology 101", count: 5 },
                { id: "stats", label: "Statistics", count: 4 },
                { id: "loose", label: "Uncategorised", count: 3 },
              ],
            },
          ]}
        />
      </GallerySection>
    </>
  );
}
