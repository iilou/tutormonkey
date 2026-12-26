"use client";

import { Moon, Sun, SunMoon } from "lucide-react";
import { useTheme } from "next-themes";
import type { ReactNode } from "react";

import { IconButton } from "@/components/ui/button";

export function ThemeRow() {
  const { theme, setTheme } = useTheme();
  const isLight = theme === "light";

  return (
    <div role="group" aria-label="Theme" className="col-span-full grid grid-cols-subgrid items-center px-2 text-sm">
      <span className="flex [&_svg]:size-4">
        <SunMoon aria-hidden="true" />
      </span>
      <span>Theme</span>
      <span className="flex rounded-control hairline border-line bg-surface p-[3px]">
        <ThemeOption label="Light theme" isChosen={isLight} onChoose={() => setTheme("light")}>
          <Sun />
        </ThemeOption>
        <ThemeOption label="Dark theme" isChosen={!isLight} onChoose={() => setTheme("dark")}>
          <Moon />
        </ThemeOption>
      </span>
    </div>
  );
}

function ThemeOption({ label, isChosen, onChoose, children }: {
  label: string;
  isChosen: boolean;
  onChoose: () => void;
  children: ReactNode;
}) {
  let variant: "selected" | "ghost" = "ghost";
  if (isChosen) {
    variant = "selected";
  }

  return (
    <IconButton
      label={label}
      variant={variant}
      size="sm"
      role="menuitemradio"
      aria-checked={isChosen}
      tabIndex={-1}
      onClick={onChoose}
      className="rounded-tab focus-visible:inset-ring focus-visible:inset-ring-fg-muted focus-visible:outline-none"
    >
      {children}
    </IconButton>
  );
}
