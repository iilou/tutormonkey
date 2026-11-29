import type { DocumentLocation } from "@/types/api";

export const paths = {
  home: {
    getHref: () => "/",
  },
  signIn: {
    getHref: (error?: string) => (error ? `/sign-in?error=${error}` : "/sign-in"),
  },
  authCallback: {
    getHref: () => "/auth/callback",
  },
  library: {
    getHref: () => "/library",
  },
  document: {
    getHref: (documentId: string, source?: DocumentLocation) => {
      const base = `/documents/${encodeURIComponent(documentId)}`;
      if (!source) {
        return base;
      }
      if (source.kind === "pdf") {
        return `${base}?sourcePage=${source.page}`;
      }
      return `${base}?sourceStart=${source.start}&sourceEnd=${source.end}`;
    },
  },
} as const;
