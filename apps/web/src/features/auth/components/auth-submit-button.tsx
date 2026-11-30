"use client";

import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

export function AuthSubmitButton({
  label,
  pendingLabel,
  variant = "primary",
}: {
  label: string;
  pendingLabel: string;
  variant?: "primary" | "outline" | "ghost";
}) {
  const { pending } = useFormStatus();
  let text = label;
  if (pending) {
    text = pendingLabel;
  }

  return (
    <Button type="submit" variant={variant} disabled={pending}>
      {text}
    </Button>
  );
}
