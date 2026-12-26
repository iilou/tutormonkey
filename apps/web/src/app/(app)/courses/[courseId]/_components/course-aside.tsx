import { ArrowLeft, BookOpen, MessageSquare } from "lucide-react";

import { ButtonLink } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { paths } from "@/config/paths";
import { CourseDescription, CourseName } from "@/features/courses/components/course-details";
import { type CourseSection, CourseSectionTabs } from "@/features/courses/components/course-section-tabs";
import { ReindexFailedButton } from "@/features/library/components/reindex-failed-button";
import type { Course, DocumentMetadata } from "@/types/api";

type CourseAsideProps = {
  course: Course;
  documents: DocumentMetadata[];
  activeSection: CourseSection;
  onSectionChange: (section: CourseSection) => void;
};

export function CourseAside({ course, documents, activeSection, onSectionChange }: CourseAsideProps) {
  const firstDocument = course.documents[0];
  const memberIds = new Set(course.documents.map((document) => document.id));
  const members = documents.filter((document) => memberIds.has(document.id));

  return (
    <Surface
      as="section"
      variant="paper"
      padding="lg"
      aria-label="Course"
      className="flex min-w-0 flex-[1_1_22rem] flex-col gap-5 max-sm:order-first max-sm:basis-full lg:max-w-100"
    >
      <div className="flex min-w-0 flex-col items-start gap-3">
        <ButtonLink
          href={paths.courses.getHref()}
          prefetch={false}
          variant="ghost"
          size="sm"
          aria-label="Back to courses"
          className="-ml-3"
        >
          <ArrowLeft />
          Courses
        </ButtonLink>
        <CourseName course={course} />
      </div>
      <CourseDescription course={course} />
      <div className="flex flex-col items-start gap-2 empty:hidden">
        {firstDocument && (
          <>
            <ButtonLink href={paths.document.getHref(firstDocument.id)} prefetch={false} size="lg">
              <BookOpen />
              Open in reader
            </ButtonLink>
            <ButtonLink
              href={paths.document.getCourseChatHref(firstDocument.id, course.id)}
              prefetch={false}
              size="lg"
            >
              <MessageSquare />
              Chat with this course
            </ButtonLink>
          </>
        )}
        <ReindexFailedButton documents={members} />
      </div>
      <hr className="-mx-5 border-line" />
      <CourseSectionTabs
        documentCount={course.documents.length}
        activeSection={activeSection}
        onChange={onSectionChange}
      />
    </Surface>
  );
}
