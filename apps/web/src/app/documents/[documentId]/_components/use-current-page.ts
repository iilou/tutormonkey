import { useCallback, useState } from "react";

type ReaderPosition = { documentId: string; page: number; pageCount: number | null };

export function useCurrentPage(documentId: string) {
  const [position, setPosition] = useState<ReaderPosition>({ documentId, page: 1, pageCount: null });
  const setCurrentPage = useCallback(
    (page: number, pageCount: number | null) => setPosition({ documentId, page, pageCount }),
    [documentId],
  );
  if (position.documentId !== documentId) {
    return { currentPage: 1, pageCount: null, setCurrentPage };
  }
  return { currentPage: position.page, pageCount: position.pageCount, setCurrentPage };
}
