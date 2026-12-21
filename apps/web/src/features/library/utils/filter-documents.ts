import type { DocumentMetadata, FileType } from "@/types/api";

const nameOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export const sortOptions = [
  { value: "newest", label: "Newest uploaded" },
  { value: "oldest", label: "Oldest uploaded" },
  { value: "name", label: "Name A–Z" },
] as const;

export type SortOrder = (typeof sortOptions)[number]["value"];
export type FileTypeFilter = "all" | FileType;

export function filterAndSort(
  documents: DocumentMetadata[],
  search: string,
  fileType: FileTypeFilter,
  sortOrder: SortOrder,
) {
  const query = search.trim().toLocaleLowerCase("en");
  const matching = documents.filter((document) => {
    const matchesSearch = document.display_name.toLocaleLowerCase("en").includes(query);
    const matchesType = fileType === "all" || document.file_type === fileType;
    return matchesSearch && matchesType;
  });

  return matching.sort((a, b) => {
    if (sortOrder === "name") {
      return nameOrder.compare(a.display_name, b.display_name);
    }
    const newerFirst = Date.parse(b.created_at) - Date.parse(a.created_at);
    if (sortOrder === "newest") {
      return newerFirst;
    }
    return -newerFirst;
  });
}
