import type { DocumentMetadata } from "./types";
import { cn } from "@/lib/utils";

export function FileTypeBadge({ type, className }: {
  type: DocumentMetadata["file_type"];
  className?: string;
}) {
  return (
    <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-semibold text-accent-foreground", className)}>
      {type === "pdf" ? "PDF" : "Text"}
    </span>
  );
}
