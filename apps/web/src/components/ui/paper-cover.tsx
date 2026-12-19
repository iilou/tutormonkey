import { FileText, Presentation, Type } from "lucide-react";
import type { ReactNode } from "react";

import type { FileType } from "@/types/api";
import { cn } from "@/utils/cn";
import { coverTitle } from "@/utils/cover-title";

export type PaperCoverSize = "md" | "sm";

const glyphs = {
  pdf: FileText,
  slides: Presentation,
  text: Type,
};

const sizes = {
  md: {
    face: "py-3 pr-3 pl-[18px]",
    title: "text-lg leading-[1.05] tracking-[-0.04em] line-clamp-5",
  },
  sm: {
    face: "py-2 pr-2 pl-3.5",
    title: "text-xs leading-tight tracking-[-0.02em] line-clamp-3",
  },
};

type PaperCoverProps = {
  name: string;
  fileType: FileType;
  size?: PaperCoverSize;
  renameField?: ReactNode;
};

export function PaperCover({ name, fileType, size = "md", renameField }: PaperCoverProps) {
  const isSmall = size === "sm";

  return (
    <span
      className={cn(
        "relative flex aspect-[3/4] min-w-0 flex-col justify-between overflow-hidden rounded-cover bg-document text-document-fg ring-1 ring-line",
        sizes[size].face,
      )}
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 border-r border-document-fg/20 bg-document-fg/14" />
      {isSmall && <span />}
      {!isSmall && <FileTypeChip fileType={fileType} />}
      {renameField}
      {!renameField && (
        <span title={name} className={cn("font-bold break-words", sizes[size].title)}>
          {coverTitle(name)}
        </span>
      )}
    </span>
  );
}

function FileTypeChip({ fileType }: { fileType: FileType }) {
  const Glyph = glyphs[fileType];
  return (
    <span className="inline-flex h-[18px] w-fit items-center gap-1 rounded-full bg-document-fg/6 px-1.5 font-mono text-2xs text-document-fg/60">
      <Glyph aria-hidden="true" className="size-3" />
      {fileType}
    </span>
  );
}
