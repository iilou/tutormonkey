export type ChatScope = { scope: "global" | "document" | "none" } | { scope: "course"; course_id: string };

const COURSE_PREFIX = "course:";

export function courseScopeId(courseId: string) {
  return `${COURSE_PREFIX}${courseId}`;
}

export function toChatScope(scopeId: string, courses: { id: string }[]): ChatScope {
  if (scopeId === "self") {
    return { scope: "document" };
  }
  if (scopeId === "none") {
    return { scope: "none" };
  }
  const courseId = scopeId.slice(COURSE_PREFIX.length);
  const isCourse = scopeId.startsWith(COURSE_PREFIX);
  const isOfferedCourse = isCourse && courses.some((course) => course.id === courseId);
  if (isOfferedCourse) {
    return { scope: "course", course_id: courseId };
  }
  return { scope: "global" };
}
