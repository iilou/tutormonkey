"use client";

import { FileText, Presentation, Type } from "lucide-react";
import Link from "next/link";

import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatDate } from "@/utils/format";

import { DocumentStatusPill } from "./document-status-pill";

export type CoverSize = "md" | "sm";

const glyphs = {
  pdf: FileText,
  slides: Presentation,
  text: Type,
};

const liftStyles =
  "transition-transform duration-[160ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:-translate-y-0.5 active:translate-y-0";

type DocumentCoverProps = {
  document: DocumentMetadata;
  size?: CoverSize;
};

export function DocumentCover({ document, size = "md" }: DocumentCoverProps) {
  if (size === "sm") {
    return <CoverFace document={document} size="sm" />;
  }

  const isAvailable = document.upload_status === "available";

  return (
    <div role="listitem" className="group/cover relative flex min-w-0 flex-col gap-2">
      {isAvailable && (
        <Link
          href={paths.document.getHref(document.id)}
          prefetch={false}
          className={cn(
            "block rounded-cover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            liftStyles,
          )}
        >
          <CoverFace document={document} size="md" />
        </Link>
      )}
      {!isAvailable && (
        <div className="opacity-60">
          <CoverFace document={document} size="md" />
        </div>
      )}
      <div className="flex min-h-6 items-center justify-between gap-2">
        <time dateTime={document.created_at} className="font-mono text-xs text-fg-muted tabular-nums">
          {formatDate(document.created_at)}
        </time>
        <DocumentStatusPill document={document} />
      </div>
    </div>
  );
}

function CoverFace({ document, size }: { document: DocumentMetadata; size: CoverSize }) {
  const Glyph = glyphs[document.file_type];
  const isSmall = size === "sm";
  let faceStyles = "p-3";
  let nameStyles = "text-[0.9375rem] leading-[1.15] line-clamp-5";
  if (isSmall) {
    faceStyles = "p-2";
    nameStyles = "text-xs leading-tight line-clamp-3";
  }

  return (
    <div
      className={cn(
        "flex aspect-[3/4] min-w-0 flex-col justify-between rounded-cover bg-document text-document-fg",
        faceStyles,
      )}
    >
      <Glyph aria-hidden="true" className="size-4 text-document-fg/50" />
      <p title={document.display_name} className={cn("font-bold tracking-[-0.03em] break-all", nameStyles)}>
        {document.display_name}
      </p>
    </div>
  );
}
