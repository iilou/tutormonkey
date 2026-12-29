import { createContext, use } from "react";

export const DocumentIdContext = createContext<string | null>(null);

export function useDocumentId() {
  const documentId = use(DocumentIdContext);
  if (documentId === null) {
    throw new Error("useDocumentId needs a DocumentIdContext.");
  }
  return documentId;
}
