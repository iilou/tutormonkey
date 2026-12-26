import type { ReactNode } from "react";

import type { FileType } from "@/types/api";
import { cn } from "@/utils/cn";

type SampleCoverProps = {
  title: string;
  source: string;
  fileType: FileType;
  drawing: ReactNode;
};

export function SampleCover({ title, source, fileType, drawing }: SampleCoverProps) {
  const isSlides = fileType === "slides";

  return (
    <li className="flex min-w-0 flex-col gap-2.5">
      <div
        aria-hidden="true"
        className={cn(
          "relative flex aspect-[3/4] flex-col justify-between overflow-hidden rounded-cover hairline border-line py-4 pr-4 pl-5.5",
          "bg-document text-document-fg",
          isSlides && "bg-document-fg text-document",
        )}
      >
        {!isSlides && (
          <span className="absolute inset-y-0 left-0 w-1.5 border-r border-document-fg/20 bg-document-fg/14" />
        )}
        <span className="font-display text-base leading-tight font-semibold tracking-[-0.02em]">{title}</span>
        <svg viewBox="0 0 120 90" className="h-[46%] w-full fill-none stroke-current stroke-[1.5]">
          {drawing}
        </svg>
        <span className="text-2xs opacity-65">{source}</span>
      </div>
      <p className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate font-semibold text-fg">{title}</span>
        <span className="shrink-0 font-mono text-2xs text-fg-muted">{fileType}</span>
      </p>
    </li>
  );
}
