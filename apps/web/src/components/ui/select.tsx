"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

import { fieldStyles } from "@/components/ui/input";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { cn } from "@/utils/cn";

type SelectOption<Value extends string> = {
  value: Value;
  label: string;
  icon?: ReactNode;
};

type SelectVariant = "field" | "ghost";

const variantStyles: Record<SelectVariant, string> = {
  field: cn(fieldStyles, "w-auto justify-between font-normal"),
  ghost: "h-8 gap-1.5 px-3 font-normal text-fg",
};

type SelectProps<Value extends string> = {
  label: string;
  variant?: SelectVariant;
  options: readonly SelectOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
  className?: string;
};

export function Select<Value extends string>({
  label,
  variant = "field",
  options,
  value,
  onChange,
  disabled,
  className,
}: SelectProps<Value>) {
  const selectedOption = options.find((option) => option.value === value);
  const items: MenuItem[] = options.map((option) => ({
    label: option.label,
    icon: option.icon,
    checked: option.value === value,
    onSelect: () => onChange(option.value),
  }));

  return (
    <Menu
      items={items}
      align="end"
      disabled={disabled}
      triggerLabel={`${label}: ${selectedOption?.label}`}
      size="md"
      className={cn("group", variantStyles[variant], className)}
      trigger={
        <>
          <span>{selectedOption?.label}</span>
          <ChevronDown className="text-fg-muted transition-transform duration-200 ease-out group-aria-expanded:rotate-180" />
        </>
      }
    />
  );
}
