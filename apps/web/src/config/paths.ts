import type { DocumentLocation } from "@/types/api";
import { assertNever } from "@/utils/assert-never";

export const paths = {
  home: {
    getHref: () => "/",
  },
  signIn: {
    getHref: (error?: string) => (error ? `/sign-in?error=${error}` : "/sign-in"),
  },
  signUp: {
    getHref: () => "/sign-up",
  },
  forgotPassword: {
    getHref: () => "/forgot-password",
  },
  library: {
    getHref: () => "/library",
  },
  courses: {
    getHref: () => "/courses",
  },
  profile: {
    getHref: () => "/profile",
  },
  course: {
    getHref: (courseId: string) => `/courses/${encodeURIComponent(courseId)}`,
  },
  document: {
    getHref: (documentId: string, source?: DocumentLocation, conversationId?: string) => {
      const base = `/documents/${encodeURIComponent(documentId)}`;
      const params = new URLSearchParams();
      if (source) {
        setSourceParams(params, source);
      }
      if (conversationId) {
        params.set("conversation", conversationId);
      }
      const query = params.toString();
      if (!query) {
        return base;
      }
      return `${base}?${query}`;
    },
    getCourseChatHref: (documentId: string, courseId: string) => {
      const params = new URLSearchParams({ chatCourse: courseId });
      return `/documents/${encodeURIComponent(documentId)}?${params}`;
    },
  },
} as const;

function setSourceParams(params: URLSearchParams, source: DocumentLocation) {
  switch (source.kind) {
    case "pdf":
      params.set("sourcePage", String(source.page));
      return;
    case "slide":
      params.set("sourceSlide", String(source.slide));
      return;
    case "text":
      params.set("sourceStart", String(source.start));
      params.set("sourceEnd", String(source.end));
      return;
    default:
      assertNever(source);
  }
}
