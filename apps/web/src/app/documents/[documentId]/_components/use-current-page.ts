import { useState } from "react";

export function useCurrentPage(documentId: string) {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageDocumentId, setPageDocumentId] = useState(documentId);
  if (pageDocumentId !== documentId) {
    setPageDocumentId(documentId);
    setCurrentPage(1);
  }
  return [currentPage, setCurrentPage] as const;
}
