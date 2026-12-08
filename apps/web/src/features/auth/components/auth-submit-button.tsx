"use client";

import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

export function AuthSubmitButton({
  label,
  pendingLabel,
  variant = "primary",
  size,
  className,
}: {
  label: string;
  pendingLabel: string;
  variant?: "primary" | "outline" | "ghost";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const { pending } = useFormStatus();
  let text = label;
  if (pending) {
    text = pendingLabel;
  }

  return (
    <Button
      type="submit"
      variant={variant}
      size={size}
      className={className}
      disabled={pending}
    >
      {text}
    </Button>
  );
}
