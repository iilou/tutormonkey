"use client";

import { FileText, Presentation } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import type { FileType } from "@/types/api";
import { cn } from "@/utils/cn";

const glyphs = {
  pdf: FileText,
  slides: Presentation,
};

type PaperCoverProps = {
  name: string;
  fileType: FileType;
  size?: "md" | "xs";
  imageUrl?: string | null;
};

const zoomOnCardHover = "transition-transform duration-300 ease-out-soft group-hover/cover:scale-[1.03]";

export function PaperCover({ name, fileType, size = "md", imageUrl }: PaperCoverProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const isTiny = size === "xs";
  const hasImage = Boolean(imageUrl) && imageUrl !== failedImageUrl;
  const frameStyles = cn("relative block aspect-[3/4] min-w-0 overflow-hidden rounded-cover", isTiny && "rounded-chip");

  if (hasImage) {
    return (
      <span title={name} className={cn(frameStyles, "bg-document")}>
        <Image
          src={imageUrl ?? ""}
          alt=""
          fill
          unoptimized
          sizes="17rem"
          className={cn("object-cover object-top", zoomOnCardHover)}
          onError={() => setFailedImageUrl(imageUrl ?? null)}
        />
        <Spine />
      </span>
    );
  }

  const Glyph = glyphs[fileType];
  return (
    <span title={name} className={cn(frameStyles, "bg-surface")}>
      <span
        className={cn(
          "absolute inset-0 flex flex-col items-center justify-center gap-2 text-fg-muted",
          "bg-[radial-gradient(120%_80%_at_50%_0%,var(--line-lit),transparent_70%)]",
          zoomOnCardHover,
        )}
      >
        <Glyph aria-hidden="true" className="size-6 stroke-[1.25]" />
        {!isTiny && <span className="font-mono text-2xs">{fileType}</span>}
      </span>
    </span>
  );
}

function Spine() {
  return (
    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 border-r border-document-fg/20 bg-document-fg/14" />
  );
}
