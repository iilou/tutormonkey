import type { Annotation } from "@/types/api";

export type PageGroup = { page: number; annotations: Annotation[] };

export function groupByPage(annotations: Annotation[]): PageGroup[] {
  const groups = new Map<number, Annotation[]>();
  for (const annotation of annotations) {
    const group = groups.get(annotation.page) ?? [];
    groups.set(annotation.page, [...group, annotation]);
  }
  return [...groups].map(([page, items]) => ({ page, annotations: items })).sort((a, b) => a.page - b.page);
}
