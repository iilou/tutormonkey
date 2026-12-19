"use client";

import { FileText, Presentation, Type } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatDate } from "@/utils/format";

import { coverTitle } from "../utils/cover-title";
import { CoverMenu } from "./cover-menu";
import { DocumentStatusPill } from "./document-status-pill";
import { DocumentTitle } from "./document-title";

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
  return <ShelfCover document={document} />;
}

function ShelfCover({ document }: { document: DocumentMetadata }) {
  const coverRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [previousName, setPreviousName] = useState<string | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const isAvailable = document.upload_status === "available";
  const isLink = isAvailable && !isRenaming;

  useEffect(() => {
    if (isRenaming) {
      titleRef.current?.focus();
      titleRef.current?.select();
    }
  }, [isRenaming]);

  function finishRename(nameBefore: string | null) {
    setPreviousName(nameBefore);
    setIsRenaming(false);
  }

  let renameField: ReactNode = null;
  if (isRenaming) {
    renameField = (
      <DocumentTitle
        document={document}
        inputRef={titleRef}
        tone="paper"
        onRenamed={finishRename}
        onClose={() => setIsRenaming(false)}
      />
    );
  }
  const face = <CoverFace document={document} size="md" renameField={renameField} />;

  return (
    <div
      ref={coverRef}
      role="listitem"
      className={cn(
        "group/cover relative flex min-w-0 flex-col gap-2 transition-opacity duration-[120ms]",
        isRemoving && "opacity-0",
      )}
    >
      {isLink && (
        <Link
          href={paths.document.getHref(document.id)}
          prefetch={false}
          aria-label={document.display_name}
          className={cn(
            "block rounded-cover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            liftStyles,
          )}
        >
          {face}
        </Link>
      )}
      {!isLink && <div className={cn(!isAvailable && "opacity-60")}>{face}</div>}
      <div className="flex min-h-6 items-center justify-between gap-2">
        <time dateTime={document.created_at} className="font-mono text-xs text-fg-muted tabular-nums">
          {formatDate(document.created_at)}
        </time>
        <DocumentStatusPill document={document} />
      </div>
      <CoverMenu
        document={document}
        contextAreaRef={coverRef}
        isRenaming={isRenaming}
        onRename={() => setIsRenaming(true)}
        previousName={previousName}
        onUndone={() => setPreviousName(null)}
        onRemovingChange={setIsRemoving}
      />
    </div>
  );
}

type CoverFaceProps = {
  document: DocumentMetadata;
  size: CoverSize;
  renameField?: ReactNode;
};

const fileTypeLabels = {
  pdf: "pdf",
  slides: "slides",
  text: "text",
};

function CoverFace({ document, size, renameField }: CoverFaceProps) {
  const Glyph = glyphs[document.file_type];
  const isSmall = size === "sm";
  let faceStyles = "py-3 pr-3 pl-[18px]";
  let nameStyles = "text-lg leading-[1.05] tracking-[-0.04em] line-clamp-5";
  if (isSmall) {
    faceStyles = "py-2 pr-2 pl-3.5";
    nameStyles = "text-xs leading-tight tracking-[-0.02em] line-clamp-3";
  }

  return (
    <span
      className={cn(
        "relative flex aspect-[3/4] min-w-0 flex-col justify-between overflow-hidden rounded-cover bg-document text-document-fg ring-1 ring-line",
        faceStyles,
      )}
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 border-r border-document-fg/12 bg-document-fg/8" />
      {!isSmall && (
        <span className="inline-flex h-[18px] w-fit items-center gap-1 rounded-full bg-document-fg/6 px-1.5 font-mono text-2xs text-document-fg/60">
          <Glyph aria-hidden="true" className="size-3" />
          {fileTypeLabels[document.file_type]}
        </span>
      )}
      {isSmall && <span />}
      {renameField}
      {!renameField && (
        <span title={document.display_name} className={cn("font-bold break-words", nameStyles)}>
          {coverTitle(document.display_name)}
        </span>
      )}
    </span>
  );
}
