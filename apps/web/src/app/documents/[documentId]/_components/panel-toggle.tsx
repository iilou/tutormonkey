"use client";

import type { ReactNode, Ref } from "react";

import { Button } from "@/components/ui/button";

type PanelToggleProps = {
  ref: Ref<HTMLButtonElement>;
  label: string;
  panelName: string;
  icon: ReactNode;
  isOpen: boolean;
  controls: string;
  onClick: () => void;
};

export function PanelToggle({ ref, label, panelName, icon, isOpen, controls, onClick }: PanelToggleProps) {
  let ariaLabel = `Open ${panelName} — ${label}`;
  let variant: "primary" | "secondary" = "secondary";
  if (isOpen) {
    ariaLabel = `Close ${panelName} — ${label}`;
    variant = "primary";
  }

  return (
    <Button
      ref={ref}
      variant={variant}
      size="lg"
      aria-label={ariaLabel}
      aria-expanded={isOpen}
      aria-controls={controls}
      onClick={onClick}
      className="max-sm:aspect-square max-sm:px-0"
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}
