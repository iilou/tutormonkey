import type { DocumentLocation, FileType } from "@/types/api";

type FileTypeConfig = {
  label: string;
  locationKind: DocumentLocation["kind"];
  hasChapters: boolean;
};

export const fileTypes: Record<FileType, FileTypeConfig> = {
  pdf: { label: "PDF", locationKind: "pdf", hasChapters: true },
  slides: { label: "Slides", locationKind: "slide", hasChapters: false },
  text: { label: "Text", locationKind: "text", hasChapters: false },
};

export const fileTypeIds = Object.keys(fileTypes) as FileType[];
