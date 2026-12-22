import type { FileType, Quiz } from "@/types/api";

const WHOLE_LABELS: Record<FileType, string> = {
  pdf: "whole book",
  slides: "whole deck",
  text: "whole document",
};

export function scopeLabel({ pages, file_type }: Quiz) {
  if (!pages) {
    return WHOLE_LABELS[file_type];
  }
  if (pages.start === pages.end) {
    return `page ${pages.start}`;
  }
  return `pages ${pages.start}–${pages.end}`;
}
