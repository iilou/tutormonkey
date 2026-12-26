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

type SelectVariant = "field" | "ghost" | "container";

const variantStyles: Record<SelectVariant, string> = {
  field: cn(fieldStyles, "w-auto justify-between font-normal"),
  ghost: "h-8 gap-1.5 px-3 font-normal text-fg",
  container: cn(
    "h-[45px] gap-2 rounded-control hairline border-line bg-surface px-3.5 text-md font-normal inset-shadow-lit",
    "hover:bg-hover [&_svg]:size-3.5",
  ),
};

type SelectProps<Value extends string> = {
  label: string;
  variant?: SelectVariant;
  prefix?: string;
  icon?: ReactNode;
  options: readonly SelectOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
  className?: string;
};

export function Select<Value extends string>({
  label,
  variant = "field",
  prefix,
  icon,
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
  const isContainer = variant === "container";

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
          {icon && <span className="flex text-fg-muted">{icon}</span>}
          {prefix && <span className="text-fg-muted">{prefix}</span>}
          <span className={cn(isContainer && "font-semibold text-fg")}>{selectedOption?.label}</span>
          <ChevronDown className="text-fg-muted transition-transform duration-200 ease-out group-aria-expanded:rotate-180" />
        </>
      }
    />
  );
}
