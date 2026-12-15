"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

export function AuthSubmitButton({
  label,
  pendingLabel,
  variant = "primary",
  size,
  compactIcon,
  className,
}: {
  label: string;
  pendingLabel: string;
  variant?: "primary" | "outline" | "ghost";
  size?: "sm" | "md" | "lg";
  compactIcon?: ReactNode;
  className?: string;
}) {
  const { pending } = useFormStatus();
  let text = label;
  if (pending) {
    text = pendingLabel;
  }

  if (!compactIcon) {
    return (
      <Button type="submit" variant={variant} size={size} className={className} disabled={pending}>
        {text}
      </Button>
    );
  }

  return (
    <Button
      type="submit"
      variant={variant}
      size={size}
      aria-label={text}
      title={text}
      className={className}
      disabled={pending}
    >
      <span className="contents sm:hidden">{compactIcon}</span>
      <span className="hidden sm:inline">{text}</span>
    </Button>
  );
}
