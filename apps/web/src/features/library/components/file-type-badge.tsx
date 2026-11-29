import type { FileType } from "@/types/api";
import { cn } from "@/utils/cn";

export function FileTypeBadge({ type, className }: { type: FileType; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-semibold text-accent-foreground",
        className,
      )}
    >
      {type === "pdf" ? "PDF" : "Text"}
    </span>
  );
}
