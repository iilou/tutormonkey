import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/utils/cn";

export const fieldStyles = cn(
  "h-8 w-full rounded-control hairline border-line bg-surface px-3 text-sm text-fg",
  "placeholder:text-fg-muted transition-colors duration-150 ease-out",
  "focus-visible:border-line-strong disabled:cursor-not-allowed disabled:text-fg-disabled",
  "[&[readonly]]:cursor-default [&[readonly]]:border-line-faint [&[readonly]]:bg-transparent",
  "[&[readonly]]:text-fg-muted [&[readonly]]:caret-transparent",
);

const pillFieldStyles = cn(
  fieldStyles,
  "h-10 rounded-full px-4 focus-visible:ring-2 focus-visible:ring-focus",
);

const formFieldStyles = cn(
  fieldStyles,
  "h-10 bg-surface focus-visible:border-line-strong focus-visible:ring-1 focus-visible:ring-focus",
);

const bareFieldStyles = cn(
  "h-8 min-w-0 rounded-control bg-transparent px-3 text-sm text-fg placeholder:text-fg-muted",
  "hover:bg-hover focus-visible:bg-hover focus-visible:ring-2 focus-visible:ring-focus",
  "disabled:text-fg-disabled",
);

type InputProps = ComponentProps<"input"> & {
  variant?: "box" | "underline" | "pill" | "bare" | "form";
  glyph?: ReactNode;
};

export function Input({ variant = "box", glyph, className, ...props }: InputProps) {
  if (variant === "pill") {
    return <input className={cn(pillFieldStyles, className)} {...props} />;
  }
  if (variant === "form") {
    return <input className={cn(formFieldStyles, className)} {...props} />;
  }
  if (variant === "bare") {
    return <input className={cn(bareFieldStyles, className)} {...props} />;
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

const bareTextareaStyles = cn(
  "block min-h-12 w-full resize-none bg-transparent text-sm text-fg placeholder:text-fg-muted",
  "focus-visible:outline-none disabled:text-fg-disabled",
);

type TextareaProps = ComponentProps<"textarea"> & {
  variant?: "box" | "bare";
};

export function Textarea({ variant = "box", className, ...props }: TextareaProps) {
  if (variant === "bare") {
    return <textarea className={cn(bareTextareaStyles, className)} {...props} />;
  }
  return <textarea className={cn(fieldStyles, "h-auto min-h-20 resize-y py-2", className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-sm text-fg-secondary", className)} {...props} />;
}
