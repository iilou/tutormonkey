"use client";

import { FileText, Presentation, Type } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatDate } from "@/utils/format";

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

function CoverFace({ document, size, renameField }: CoverFaceProps) {
  const Glyph = glyphs[document.file_type];
  const isSmall = size === "sm";
  let faceStyles = "p-3";
  let nameStyles = "text-[0.9375rem] leading-[1.15] line-clamp-5";
  if (isSmall) {
    faceStyles = "p-2";
    nameStyles = "text-xs leading-tight line-clamp-3";
  }

  return (
    <span
      className={cn(
        "flex aspect-[3/4] min-w-0 flex-col justify-between rounded-cover bg-document text-document-fg ring-1 ring-line",
        faceStyles,
      )}
    >
      <Glyph aria-hidden="true" className="size-4 text-document-fg/50" />
      {renameField}
      {!renameField && (
        <span title={document.display_name} className={cn("font-bold tracking-[-0.03em] break-all", nameStyles)}>
          {document.display_name}
        </span>
      )}
    </span>
  );
}
