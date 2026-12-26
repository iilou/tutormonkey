import type { ComponentProps } from "react";

import { cn } from "@/utils/cn";

export const fieldStyles = cn(
  "h-10 w-full rounded-control hairline border-line bg-surface px-3 text-sm text-fg",
  "placeholder:text-fg-muted transition-colors duration-150 ease-out",
  "focus-visible:border-line-strong focus-visible:ring-1 focus-visible:ring-focus",
  "disabled:cursor-not-allowed disabled:text-fg-disabled",
  "[&[readonly]]:cursor-default [&[readonly]]:border-line-faint [&[readonly]]:bg-transparent",
  "[&[readonly]]:text-fg-muted [&[readonly]]:caret-transparent",
);

const bareFieldStyles = cn(
  "h-8 min-w-0 rounded-control bg-transparent px-3 text-sm text-fg placeholder:text-fg-muted",
  "hover:bg-hover focus-visible:bg-hover focus-visible:ring-2 focus-visible:ring-focus",
  "disabled:text-fg-disabled",
);

type InputProps = ComponentProps<"input"> & {
  variant?: "box" | "bare";
};

export function Input({ variant = "box", className, ...props }: InputProps) {
  if (variant === "bare") {
    return <input className={cn(bareFieldStyles, className)} {...props} />;
  }
  return <input className={cn(fieldStyles, className)} {...props} />;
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
