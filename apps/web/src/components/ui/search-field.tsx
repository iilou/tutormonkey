"use client";

import { Search, X } from "lucide-react";
import { useRef } from "react";

import { IconButton } from "@/components/ui/button";
import { cn } from "@/utils/cn";

type SearchFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

export function SearchField({ label, value, onChange, className }: SearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasValue = value !== "";

  function clear() {
    onChange("");
    inputRef.current?.focus();
  }

  return (
    <span
      className={cn(
        "flex h-8 min-w-0 items-center gap-2 rounded-control pr-0.5 pl-3 text-fg-muted",
        "transition-colors duration-150 ease-out hover:bg-hover focus-within:bg-hover",
        "has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-accent",
        className,
      )}
    >
      <Search aria-hidden="true" className="size-4 shrink-0" />
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-full min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-fg-muted [&::-webkit-search-cancel-button]:appearance-none"
      />
      {hasValue && (
        <IconButton label="Clear search" size="sm" onClick={clear}>
          <X />
        </IconButton>
      )}
    </span>
  );
}
