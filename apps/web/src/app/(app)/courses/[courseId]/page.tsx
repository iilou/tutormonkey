import type { Metadata } from "next";

import { CourseView } from "./_components/course-view";

export const metadata: Metadata = { title: "Course | TutorMonkey" };

export default async function CoursePage({ params }: PageProps<"/courses/[courseId]">) {
  const { courseId } = await params;

  return <CourseView key={courseId} courseId={courseId} />;
}
