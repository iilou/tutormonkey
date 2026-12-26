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
  let ariaLabel = `Open ${panelName}`;
  let variant: "ghost" | "selected" = "ghost";
  if (isOpen) {
    ariaLabel = `Close ${panelName}`;
    variant = "selected";
  }

  return (
    <Button
      ref={ref}
      variant={variant}
      size="md"
      aria-label={ariaLabel}
      aria-expanded={isOpen}
      aria-controls={controls}
      onClick={onClick}
      className="rounded-control max-sm:aspect-square max-sm:px-0"
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}
