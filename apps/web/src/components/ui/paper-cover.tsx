"use client";

import { FileText, Presentation, Type } from "lucide-react";
import Image from "next/image";
import { type ReactNode, useState } from "react";

import type { FileType } from "@/types/api";
import { cn } from "@/utils/cn";
import { coverTitle } from "@/utils/cover-title";

export type PaperCoverSize = "md" | "sm" | "xs";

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
  xs: {
    face: "p-1 pl-2",
    title: "text-3xs leading-tight line-clamp-3",
  },
};

type PaperCoverProps = {
  name: string;
  fileType: FileType;
  size?: PaperCoverSize;
  imageUrl?: string | null;
  renameField?: ReactNode;
  variant?: "paper" | "thumbnail";
};

const zoomOnCardHover = "transition-transform duration-300 ease-out-soft group-hover/cover:scale-[1.03]";

export function PaperCover({ name, fileType, size = "md", imageUrl, renameField, variant = "paper" }: PaperCoverProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const isSmall = size !== "md";
  const radius = cn("rounded-cover", size === "xs" && "rounded-chip");
  const hasImage = Boolean(imageUrl) && imageUrl !== failedImageUrl && !renameField;
  const isThumbnail = variant === "thumbnail";

  if (hasImage) {
    return (
      <span
        title={name}
        className={cn("relative block aspect-[3/4] min-w-0 overflow-hidden bg-document", radius, !isThumbnail && "ring-1 ring-line")}
      >
        <Image
          src={imageUrl ?? ""}
          alt=""
          fill
          unoptimized
          sizes="17rem"
          className={cn("object-cover object-top", isThumbnail && zoomOnCardHover)}
          onError={() => setFailedImageUrl(imageUrl ?? null)}
        />
        <Spine />
      </span>
    );
  }

  if (isThumbnail) {
    return <PlaceholderThumbnail name={name} fileType={fileType} size={size} className={radius} />;
  }

  return (
    <span
      className={cn(
        "relative flex aspect-[3/4] min-w-0 flex-col justify-between overflow-hidden bg-document text-document-fg ring-1 ring-line",
        radius,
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

type PlaceholderThumbnailProps = {
  name: string;
  fileType: FileType;
  size: PaperCoverSize;
  className: string;
};

function PlaceholderThumbnail({ name, fileType, size, className }: PlaceholderThumbnailProps) {
  const Glyph = glyphs[fileType];
  return (
    <span title={name} className={cn("relative block aspect-[3/4] min-w-0 overflow-hidden bg-surface", className)}>
      <span
        className={cn(
          "absolute inset-0 flex flex-col items-center justify-center gap-2 text-fg-muted",
          "bg-[radial-gradient(120%_80%_at_50%_0%,var(--line-lit),transparent_70%)]",
          zoomOnCardHover,
        )}
      >
        <Glyph aria-hidden="true" className="size-6 stroke-[1.25]" />
        {size !== "xs" && <span className="font-mono text-2xs">{fileType}</span>}
      </span>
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
