import { useRouter } from "next/navigation";
import { useRef } from "react";

import { paths } from "@/config/paths";
import { useCourses } from "@/features/courses/api/get-courses";
import { courseOfDocument } from "@/features/courses/utils/course-of-document";
import { neighbourDocument } from "@/features/courses/utils/neighbour-document";

export function useCourseNavigation(documentId: string) {
  const coursesQuery = useCourses();
  const router = useRouter();
  const navigatingFrom = useRef<string | null>(null);

  function goToNeighbour(step: -1 | 1) {
    const course = courseOfDocument(coursesQuery.data ?? [], documentId);
    const isAlreadyLeaving = navigatingFrom.current === documentId;
    if (isAlreadyLeaving || !course) {
      return;
    }
    const nextId = neighbourDocument(course, documentId, step);
    if (!nextId) {
      return;
    }
    navigatingFrom.current = documentId;
    router.push(paths.document.getHref(nextId));
  }

  return { goToNeighbour };
}
