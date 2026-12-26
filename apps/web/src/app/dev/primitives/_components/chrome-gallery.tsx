"use client";

import { ArrowDownAZ, CalendarArrowDown, CalendarArrowUp, FileText, Heart, Presentation } from "lucide-react";
import { useState } from "react";

import { Wordmark } from "@/components/layouts/wordmark";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { SectionCard } from "@/components/ui/section-card";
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
  const [compactView, setCompactView] = useState<ViewId>("shelf");
  const [sort, setSort] = useState<SortId>("newest");
  const [fileType, setFileType] = useState<string | null>(null);
  const [course, setCourse] = useState<string | null>("bio");

  return (
    <>
      <GallerySection number="08" title="Headline and wordmark">
        <div className="flex flex-col items-start gap-3">
          <Wordmark />
          <p className="page-title">Your study library</p>
        </div>
      </GallerySection>

      <GallerySection number="09" title="Segmented tabs and select">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            variant="segmented"
            label="Gallery view"
            idPrefix="gallery-view"
            tabs={viewTabs}
            activeTab={view}
            onChange={setView}
          />
          <Tabs
            variant="segmented"
            isCompact
            label="Compact gallery view"
            idPrefix="compact-gallery-view"
            tabs={viewTabs}
            activeTab={compactView}
            onChange={setCompactView}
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

      <GallerySection number="10" title="Filter chips">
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

      <GallerySection number="11" title="Cards and empty states">
        <div className="grid max-w-3xl items-start gap-4 sm:grid-cols-2">
          <EmptyState title="Make your first course" message="Group documents so chat can answer across them." />
          <EmptyState title="Course not found" message="It may have been deleted, or the link is wrong.">
            <Button variant="primary">Back to courses</Button>
          </EmptyState>
          <EmptyState size="panel" title="No annotations yet" message="Add one to the page you’re reading." />
          <SectionCard title="Account">
            <p>Card content.</p>
          </SectionCard>
        </div>
      </GallerySection>
    </>
  );
}
