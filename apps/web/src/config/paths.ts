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
    getHref: (documentId: string, source?: DocumentLocation, conversationId?: string) => {
      const base = `/documents/${encodeURIComponent(documentId)}`;
      const params = new URLSearchParams();
      if (source?.kind === "pdf") {
        params.set("sourcePage", String(source.page));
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
