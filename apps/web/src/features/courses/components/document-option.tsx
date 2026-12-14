import { Check } from "lucide-react";

import type { DocumentMetadata, FileType } from "@/types/api";
import { cn } from "@/utils/cn";

const fileTypeLabels: Record<FileType, string> = {
  pdf: "PDF",
  text: "Text",
  slides: "Slides",
};

type DocumentOptionProps = {
  document: DocumentMetadata;
  checked: boolean;
  otherCourseNames: string[];
  onToggle: () => void;
};

export function DocumentOption({ document, checked, otherCourseNames, onToggle }: DocumentOptionProps) {
  const hasOtherCourses = otherCourseNames.length > 0;

  return (
    <label className="flex cursor-pointer items-start gap-3 border-b border-line-faint py-3 last:border-b-0">
      <span className="relative mt-0.5 flex size-4 shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className={cn(
            "peer size-4 cursor-pointer appearance-none rounded-[4px] border border-line-strong",
            "transition-colors duration-150 ease-out checked:border-fg checked:bg-fg",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg-muted",
          )}
        />
        <Check
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden size-4 p-0.5 text-canvas peer-checked:block"
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center justify-between gap-3">
          <span title={document.display_name} className={cn("truncate", checked && "text-fg")}>
            {document.display_name}
          </span>
          <span className="shrink-0 text-xs text-fg-muted">{fileTypeLabels[document.file_type]}</span>
        </span>
        {hasOtherCourses && <span className="text-xs text-fg-muted">Also in {otherCourseNames.join(", ")}</span>}
      </span>
    </label>
  );
}
