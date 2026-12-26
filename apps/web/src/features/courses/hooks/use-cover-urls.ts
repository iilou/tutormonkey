import type { CourseDocument } from "@/types/api";

import { useLibraryDocuments } from "../api/get-library-documents";

export type CoveredDocument = CourseDocument & { cover_url: string | null };

export function useCoverUrls() {
  const documentsQuery = useLibraryDocuments();
  const coverUrls = new Map(documentsQuery.data?.map((document) => [document.id, document.cover_url]));

  return function withCovers(documents: CourseDocument[]): CoveredDocument[] {
    return documents.map((document) => ({ ...document, cover_url: coverUrls.get(document.id) ?? null }));
  };
}
