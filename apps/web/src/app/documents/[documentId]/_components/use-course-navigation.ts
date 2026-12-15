import { useRouter } from "next/navigation";
import { useRef } from "react";

import { paths } from "@/config/paths";
import { useCourses } from "@/features/courses/api/get-courses";
import { neighbourDocument } from "@/features/courses/utils/neighbour-document";
import { useSetCurrentCourse } from "@/features/library/api/set-current-course";

type CourseNavigationOptions = {
  documentId: string;
  currentCourseId: string | null;
};

export function useCourseNavigation({ documentId, currentCourseId }: CourseNavigationOptions) {
  const coursesQuery = useCourses();
  const setCurrentCourse = useSetCurrentCourse();
  const router = useRouter();
  const navigatingFrom = useRef<string | null>(null);

  async function goToNeighbour(step: -1 | 1) {
    const isAlreadyLeaving = navigatingFrom.current === documentId;
    if (isAlreadyLeaving || !currentCourseId || !coursesQuery.data) {
      return;
    }
    const nextId = neighbourDocument(coursesQuery.data, currentCourseId, documentId, step);
    if (!nextId) {
      return;
    }
    navigatingFrom.current = documentId;
    try {
      await setCurrentCourse.mutateAsync({ documentId: nextId, courseId: currentCourseId });
    } catch {}
    router.push(paths.document.getHref(nextId));
  }

  return { goToNeighbour };
}
