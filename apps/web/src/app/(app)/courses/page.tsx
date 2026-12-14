import type { Metadata } from "next";

import { CourseList } from "@/features/courses/components/course-list";
import { NewCourseButton } from "@/features/courses/components/new-course-button";

export const metadata: Metadata = { title: "Courses | TutorMonkey" };

export default function CoursesPage() {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl tracking-[-0.02em]">Courses</h1>
        <NewCourseButton />
      </header>
      <CourseList />
    </div>
  );
}
