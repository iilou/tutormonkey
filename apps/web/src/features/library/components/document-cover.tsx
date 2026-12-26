"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";

import { PaperCover } from "@/components/ui/paper-cover";
import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";
import { coverTitle } from "@/utils/cover-title";
import { formatDate } from "@/utils/format";

import { CoverMenu } from "./cover-menu";
import { DocumentStatusPill } from "./document-status-pill";
import { DocumentTitle } from "./document-title";

const STAGGER_MS = 40;
const MAX_STAGGERED = 12;

const frameStyles = cn(
  "block overflow-hidden rounded-cover hairline border-line",
  "transition-[transform,border-color] duration-300 ease-out-soft",
  "group-hover/cover:-translate-y-0.5 group-hover/cover:border-line-strong",
);

type DocumentCoverProps = {
  document: DocumentMetadata;
  index?: number;
};

export function DocumentCover({ document, index = 0 }: DocumentCoverProps) {
  const coverRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [previousName, setPreviousName] = useState<string | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const isAvailable = document.upload_status === "available";
  const isLink = isAvailable && !isRenaming;
  const uploadedOn = formatDate(document.created_at);
  const staggerStyle: CSSProperties = { animationDelay: `${Math.min(index, MAX_STAGGERED) * STAGGER_MS}ms` };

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

  const thumbnail = (
    <span className="relative block">
      <span className={cn("block", !isAvailable && "opacity-60")}>
        <PaperCover name={document.display_name} fileType={document.file_type} imageUrl={document.cover_url} />
      </span>
      <DocumentStatusPill document={document} className="absolute bottom-2 left-3" />
    </span>
  );

  return (
    <div
      ref={coverRef}
      role="listitem"
      style={staggerStyle}
      className={cn(
        "group/cover relative flex min-w-0 animate-card-in flex-col gap-2.5 transition-opacity duration-[120ms]",
        isRemoving && "opacity-0",
      )}
    >
      {isLink && (
        <Link
          href={paths.document.getHref(document.id)}
          prefetch={false}
          aria-label={document.display_name}
          className={cn(frameStyles, "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus")}
        >
          {thumbnail}
        </Link>
      )}
      {!isLink && <div className={frameStyles}>{thumbnail}</div>}
      <div className="flex min-h-6 min-w-0 items-center gap-2">
        {isRenaming && (
          <DocumentTitle
            document={document}
            inputRef={titleRef}
            onRenamed={finishRename}
            onClose={() => setIsRenaming(false)}
          />
        )}
        {!isRenaming && (
          <span title={document.display_name} className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">
            {coverTitle(document.display_name)}
          </span>
        )}
        <time
          dateTime={document.created_at}
          title={`Uploaded ${uploadedOn}`}
          className="ml-auto shrink-0 font-mono text-2xs text-fg-muted"
        >
          <span className="sr-only">Uploaded {uploadedOn}, </span>
          {document.file_type}
        </time>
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
