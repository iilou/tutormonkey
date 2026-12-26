import { paths } from "@/config/paths";
import { CourseCard } from "@/features/courses/components/course-card";

import type { ShelfRow } from "./shelf-rows";

type StacksViewProps = {
  stacks: ShelfRow[];
  onShowUncategorised: () => void;
};

export function StacksView({ stacks, onShowUncategorised }: StacksViewProps) {
  return (
    <div role="list" aria-label="Courses" className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
      {stacks.map((stack) => (
        <CourseCard
          key={stack.id}
          name={stack.name}
          documents={stack.documents}
          target={stackTarget(stack, onShowUncategorised)}
        />
      ))}
    </div>
  );
}

function stackTarget(stack: ShelfRow, onShowUncategorised: () => void) {
  if (stack.courseId) {
    return { href: paths.course.getHref(stack.courseId) };
  }
  return { onSelect: onShowUncategorised };
}
