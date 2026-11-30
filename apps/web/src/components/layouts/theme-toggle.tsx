"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

import { IconButton } from "@/components/ui/button";

const subscribe = () => () => {};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const isLight = hydrated && theme === "light";

  let nextTheme = "light";
  let label = "Switch to light theme";
  let icon = <Moon />;
  if (isLight) {
    nextTheme = "dark";
    label = "Switch to dark theme";
    icon = <Sun />;
  }

  return (
    <IconButton label={label} size="sm" disabled={!hydrated} onClick={() => setTheme(nextTheme)}>
      {icon}
    </IconButton>
  );
}
