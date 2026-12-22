import { sortByName } from "@/utils/sort-by-name";

import { useLibraryDocuments } from "../api/get-library-documents";

export function useReadableDocuments() {
  const documentsQuery = useLibraryDocuments();
  const availableDocuments = (documentsQuery.data ?? []).filter((document) => document.upload_status === "available");
  const readableDocuments = sortByName(availableDocuments, (document) => document.display_name);
  return { documentsQuery, readableDocuments };
}
