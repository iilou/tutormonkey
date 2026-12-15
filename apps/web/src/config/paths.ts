import type { DocumentLocation } from "@/types/api";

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
    getHref: (error?: string) => (error ? `/forgot-password?error=${error}` : "/forgot-password"),
  },
  resetPassword: {
    getHref: () => "/reset-password",
  },
  authCallback: {
    getHref: (next?: string) => (next ? `/auth/callback?next=${encodeURIComponent(next)}` : "/auth/callback"),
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
      if (source?.kind === "pdf") {
        params.set("sourcePage", String(source.page));
      }
      if (source?.kind === "slide") {
        params.set("sourceSlide", String(source.slide));
      }
      if (source?.kind === "text") {
        params.set("sourceStart", String(source.start));
        params.set("sourceEnd", String(source.end));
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
  },
} as const;
