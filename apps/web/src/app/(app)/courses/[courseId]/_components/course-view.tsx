"use client";

import { useState } from "react";

import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { Surface } from "@/components/ui/surface";
import { TabPanel } from "@/components/ui/tabs";
import { paths } from "@/config/paths";
import { useCourses } from "@/features/courses/api/get-courses";
import { COURSE_SECTION_ID, type CourseSection } from "@/features/courses/components/course-section-tabs";
import { useDocuments } from "@/features/library/api/get-documents";

import { CourseAside } from "./course-aside";
import { CourseDocuments } from "./course-documents";

export function CourseView({ courseId }: { courseId: string }) {
  const coursesQuery = useCourses();
  const documentsQuery = useDocuments();
  const [section, setSection] = useState<CourseSection>("documents");

  if (coursesQuery.isPending || documentsQuery.isPending) {
    return (
      <p role="status" className="text-fg-muted">
        Loading course…
      </p>
    );
  }

  const hasNoData = !coursesQuery.data || !documentsQuery.data;
  if (hasNoData) {
    return (
      <LoadError
        message="Couldn’t load this course."
        onRetry={() => Promise.all([coursesQuery.refetch(), documentsQuery.refetch()])}
      />
    );
  }

  const course = coursesQuery.data.find((candidate) => candidate.id === courseId);
  if (!course) {
    return <CourseNotFound />;
  }

  return (
    <div className="keeps-scrollbar-space flex flex-wrap items-start gap-4">
      <Surface
        as="section"
        variant="paper"
        padding="lg"
        aria-label="Course content"
        className="min-w-0 flex-[999_1_34rem] max-sm:basis-full"
      >
        <TabPanel idPrefix={COURSE_SECTION_ID} tab="documents" activeTab={section}>
          <CourseDocuments
            course={course}
            documents={documentsQuery.data}
            onUploaded={() => void coursesQuery.refetch()}
          />
        </TabPanel>
        <TabPanel idPrefix={COURSE_SECTION_ID} tab="flashcards" activeTab={section}>
          <EmptyState
            size="panel"
            title="Flashcards are coming"
            message="You’ll be able to make a deck from the documents in this course."
          />
        </TabPanel>
        <TabPanel idPrefix={COURSE_SECTION_ID} tab="quizzes" activeTab={section}>
          <EmptyState
            size="panel"
            title="Quizzes are coming"
            message="You’ll be able to test yourself on the documents in this course."
          />
        </TabPanel>
      </Surface>
      <CourseAside
        course={course}
        documents={documentsQuery.data}
        activeSection={section}
        onSectionChange={setSection}
      />
    </div>
  );
}

function CourseNotFound() {
  return (
    <EmptyState title="Course not found" message="It may have been deleted, or the link is wrong." headingLevel="h1">
      <ButtonLink href={paths.courses.getHref()} variant="primary">
        Back to courses
      </ButtonLink>
    </EmptyState>
  );
}
