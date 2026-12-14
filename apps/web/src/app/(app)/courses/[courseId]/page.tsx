import type { Metadata } from "next";

import { OpenFirstDocument } from "@/features/courses/components/open-first-document";

export const metadata: Metadata = { title: "Course | TutorMonkey" };

export default async function CoursePage({ params }: PageProps<"/courses/[courseId]">) {
  const { courseId } = await params;

  return <OpenFirstDocument courseId={courseId} />;
}
