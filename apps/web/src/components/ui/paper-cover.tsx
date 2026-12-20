"use client";

import { FileText, Presentation, Type } from "lucide-react";
import Image from "next/image";
import { type ReactNode, useState } from "react";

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
    title: "text-lg leading-[1.05] tracking-[-0.03em] line-clamp-5",
  },
  sm: {
    face: "py-2 pr-2 pl-3.5",
    title: "text-xs leading-tight line-clamp-3",
  },
};

type PaperCoverProps = {
  name: string;
  fileType: FileType;
  size?: PaperCoverSize;
  imageUrl?: string | null;
  renameField?: ReactNode;
};

export function PaperCover({ name, fileType, size = "md", imageUrl, renameField }: PaperCoverProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const isSmall = size === "sm";
  const hasImage = Boolean(imageUrl) && imageUrl !== failedImageUrl && !renameField;

  if (hasImage) {
    return (
      <span title={name} className="relative block aspect-[3/4] min-w-0 overflow-hidden rounded-cover bg-document ring-1 ring-line">
        <Image
          src={imageUrl ?? ""}
          alt=""
          fill
          unoptimized
          sizes="10rem"
          className="object-cover object-top"
          onError={() => setFailedImageUrl(imageUrl ?? null)}
        />
        <Spine />
      </span>
    );
  }

  return (
    <span
      className={cn(
        "relative flex aspect-[3/4] min-w-0 flex-col justify-between overflow-hidden rounded-cover bg-document text-document-fg ring-1 ring-line",
        sizes[size].face,
      )}
    >
      <Spine />
      {isSmall && <span />}
      {!isSmall && <FileTypeChip fileType={fileType} />}
      {renameField}
      {!renameField && (
        <span title={name} className={cn("font-semibold break-words", sizes[size].title)}>
          {coverTitle(name)}
        </span>
      )}
    </span>
  );
}

function Spine() {
  return (
    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 border-r border-document-fg/20 bg-document-fg/14" />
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
