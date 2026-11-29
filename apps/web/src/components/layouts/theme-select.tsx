"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

import { fieldStyles } from "@/components/ui/input";
import { cn } from "@/utils/cn";

const subscribe = () => () => {};

export function ThemeSelect({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const isLight = hydrated && theme === "light";
  let selectedTheme = "dark";
  if (isLight) {
    selectedTheme = "light";
  }

  return (
    <label className="flex items-center gap-2 text-sm text-fg-muted">
      <span className={compact ? "sr-only" : undefined}>Theme</span>
      <select
        className={cn(fieldStyles, "w-auto pr-8", compact && "h-7 px-2 font-medium text-fg")}
        disabled={!hydrated}
        value={selectedTheme}
        onChange={(event) => setTheme(event.target.value)}
      >
        <option value="dark">Dark</option>
        <option value="light">Light</option>
      </select>
    </label>
  );
}
