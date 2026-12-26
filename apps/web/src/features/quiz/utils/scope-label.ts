import type { FileType, Quiz } from "@/types/api";

const WHOLE_LABELS: Record<FileType, string> = {
  pdf: "whole book",
  slides: "whole deck",
};

const UNITS: Record<FileType, string> = {
  pdf: "page",
  slides: "slide",
};

export function scopeLabel({ pages, topic, file_type }: Quiz) {
  const parts: string[] = [];
  if (topic) {
    parts.push(topic);
  }
  if (pages && pages.start === pages.end) {
    parts.push(`${UNITS[file_type]} ${pages.start}`);
  } else if (pages) {
    parts.push(`${UNITS[file_type]}s ${pages.start}–${pages.end}`);
  }
  return parts.join(" · ") || WHOLE_LABELS[file_type];
}
