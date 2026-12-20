import type { Metadata } from "next";

import { CourseList } from "@/features/courses/components/course-list";
import { CoursesBadge } from "@/features/courses/components/courses-badge";
import { NewCourseButton } from "@/features/courses/components/new-course-button";

export const metadata: Metadata = { title: "Courses | TutorMonkey" };

export default function CoursesPage() {
  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col items-start gap-4">
          <CoursesBadge />
          <h1 className="page-title">Your courses</h1>
        </div>
        <NewCourseButton />
      </header>
      <CourseList />
    </div>
  );
}
