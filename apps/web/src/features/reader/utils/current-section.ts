import type { DocumentSection } from "@/types/api";

export function findCurrentPath(sections: DocumentSection[], page: number): string[] {
  const containing = sections.filter((section) => section.start_page <= page && page <= section.end_page);
  const current = containing.at(-1);
  if (!current) {
    return [];
  }
  return [current.id, ...findCurrentPath(current.children, page)];
}
