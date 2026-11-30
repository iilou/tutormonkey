"use client";

import { ChevronDown } from "lucide-react";

import { fieldStyles } from "@/components/ui/input";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { cn } from "@/utils/cn";

type SelectOption<Value extends string> = {
  value: Value;
  label: string;
};

type SelectProps<Value extends string> = {
  label: string;
  options: readonly SelectOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
  className?: string;
};

export function Select<Value extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  className,
}: SelectProps<Value>) {
  const selectedOption = options.find((option) => option.value === value);
  const items: MenuItem[] = options.map((option) => ({
    label: option.label,
    checked: option.value === value,
    onSelect: () => onChange(option.value),
  }));

  return (
    <Menu
      items={items}
      align="end"
      disabled={disabled}
      triggerLabel={`${label}: ${selectedOption?.label}`}
      className={cn(fieldStyles, "w-auto justify-between font-normal", className)}
      trigger={
        <>
          <span>{selectedOption?.label}</span>
          <ChevronDown className="text-fg-muted" />
        </>
      }
    />
  );
}
