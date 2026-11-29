import type { FileType } from "@/types/api";
import { cn } from "@/utils/cn";

export function FileTypeBadge({ type, className }: { type: FileType; className?: string }) {
  let label = "Text";
  if (type === "pdf") {
    label = "PDF";
  }

  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-chip bg-surface-subtle px-1.5 font-mono text-2xs tracking-[0.04em] text-fg-muted uppercase",
        className,
      )}
    >
      {label}
    </span>
  );
}
