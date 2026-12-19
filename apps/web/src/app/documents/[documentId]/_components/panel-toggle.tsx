"use client";

import type { ReactNode, Ref } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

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
  let variant: "ghost" | "raised" = "ghost";
  let iconColor = "";
  if (isOpen) {
    ariaLabel = `Close ${panelName}`;
    variant = "raised";
    iconColor = "[&_svg]:text-accent";
  }

  return (
    <Button
      ref={ref}
      variant={variant}
      size="md"
      isMono
      aria-label={ariaLabel}
      aria-expanded={isOpen}
      aria-controls={controls}
      onClick={onClick}
      className={cn("max-sm:aspect-square max-sm:px-0", iconColor)}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}
