import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/utils/cn";

export const fieldStyles = cn(
  "h-8 w-full rounded-control border border-line px-3 text-sm text-fg",
  "placeholder:text-fg-muted transition-colors duration-150 ease-out",
  "focus-visible:border-line-strong disabled:cursor-not-allowed disabled:text-fg-disabled",
);

const pillFieldStyles = cn(
  fieldStyles,
  "h-10 rounded-full bg-canvas px-4 focus-visible:ring-2 focus-visible:ring-accent",
);

type InputProps = ComponentProps<"input"> & {
  variant?: "box" | "underline" | "pill";
  glyph?: ReactNode;
};

export function Input({ variant = "box", glyph, className, ...props }: InputProps) {
  if (variant === "pill") {
    return <input className={cn(pillFieldStyles, className)} {...props} />;
  }
  const isUnderline = variant === "underline";
  if (!isUnderline) {
    return <input className={cn(fieldStyles, className)} {...props} />;
  }
  return (
    <span
      className={cn(
        "flex h-10 w-full items-center gap-2 border-b border-line transition-colors duration-150 ease-out",
        "focus-within:border-line-strong",
        className,
      )}
    >
      {glyph && (
        <span aria-hidden="true" className="text-base text-fg-muted">
          {glyph}
        </span>
      )}
      <input
        className="h-full min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-fg-muted disabled:text-fg-disabled"
        {...props}
      />
    </span>
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(fieldStyles, "h-auto min-h-20 resize-y py-2", className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-sm text-fg-secondary", className)} {...props} />;
}
