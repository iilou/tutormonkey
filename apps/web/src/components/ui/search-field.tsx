"use client";

import { Search, X } from "lucide-react";
import { useRef } from "react";

import { IconButton } from "@/components/ui/button";
import { cn } from "@/utils/cn";

const variants = {
  bare: "h-8 hover:bg-hover focus-within:bg-hover",
  field: "h-10 hairline border-line bg-surface",
  container: "h-[45px] hairline border-line bg-surface inset-shadow-lit hover:bg-hover focus-within:bg-hover",
};

type SearchFieldProps = {
  label: string;
  variant?: keyof typeof variants;
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

export function SearchField({ label, variant = "bare", value, onChange, className }: SearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasValue = value !== "";

  function clear() {
    onChange("");
    inputRef.current?.focus();
  }

  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-control pr-0.5 pl-3 text-fg-muted",
        "transition-colors duration-150 ease-out",
        variants[variant],
        "has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-focus",
        className,
      )}
    >
      <Search aria-hidden="true" className="size-3.5 shrink-0" />
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-fg-muted [&::-webkit-search-cancel-button]:appearance-none",
          variant === "container" && "text-md",
        )}
      />
      {hasValue && (
        <IconButton label="Clear search" size="sm" onClick={clear}>
          <X />
        </IconButton>
      )}
    </span>
  );
}
