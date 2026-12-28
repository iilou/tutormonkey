import { paths } from "@/config/paths";
import { CourseCard } from "@/features/courses/components/course-card";

import type { CourseStack } from "./stack-rows";

export function StacksView({ stacks }: { stacks: CourseStack[] }) {
  return (
    <div role="list" aria-label="Courses" className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
      {stacks.map((stack) => (
        <CourseCard
          key={stack.courseId}
          name={stack.name}
          documents={stack.documents}
          href={paths.course.getHref(stack.courseId)}
        />
      ))}
    </div>
  );
}
