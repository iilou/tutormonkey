"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

import { Select } from "@/components/ui/select";

const themeOptions = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

const subscribe = () => () => {};

export function ThemeSelect() {
  const { theme, setTheme } = useTheme();
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const isLight = hydrated && theme === "light";
  let selectedTheme = "dark";
  if (isLight) {
    selectedTheme = "light";
  }

  return (
    <Select
      label="Theme"
      options={themeOptions}
      value={selectedTheme}
      onChange={setTheme}
      disabled={!hydrated}
      className="h-7 px-2 font-medium"
    />
  );
}
