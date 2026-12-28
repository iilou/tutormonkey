import { Alert, AlertDescription } from "@/components/ui/alert";
import type { Course } from "@/types/api";
import { describeEmptiedCourses } from "@/utils/emptied-courses";

export function EmptiedCoursesWarning({ emptied }: { emptied: Course[] }) {
  const warning = describeEmptiedCourses(emptied);
  if (!warning) {
    return null;
  }
  return (
    <Alert>
      <AlertDescription>{warning}</AlertDescription>
    </Alert>
  );
}
