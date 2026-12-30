"use client";

import { Search, X } from "lucide-react";
import { type FocusEvent, type KeyboardEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { IconButton } from "@/components/ui/button";
import { cn } from "@/utils/cn";

type ExpandingSearchProps = {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
};

export function ExpandingSearch({ label, placeholder, value, onChange }: ExpandingSearchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const hasValue = value !== "";

  function toggle() {
    const isClosing = isOpen && !hasValue;
    if (isClosing) {
      setIsOpen(false);
      return;
    }
    flushSync(() => setIsOpen(true));
    inputRef.current?.focus();
  }

  function clear() {
    onChange("");
    inputRef.current?.focus();
  }

  function closeWhenLeftEmpty(event: FocusEvent<HTMLElement>) {
    const isStillInside = event.currentTarget.contains(event.relatedTarget);
    if (!isStillInside && !hasValue) {
      setIsOpen(false);
    }
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== "Escape" || !isOpen) {
      return;
    }
    event.preventDefault();
    onChange("");
    setIsOpen(false);
    toggleRef.current?.focus();
  }

  return (
    <div
      role="search"
      onBlur={closeWhenLeftEmpty}
      onKeyDown={closeOnEscape}
      className={cn(
        "flex h-9 w-9 items-center overflow-hidden rounded-full",
        "duration-[360ms] ease-out-soft sm:transition-[width,background-color]",
        "has-[input:focus-visible]:ring-1 has-[input:focus-visible]:ring-line-strong",
        isOpen && "w-60 bg-hover max-sm:order-last max-sm:w-full max-sm:animate-soften-in",
      )}
    >
      <IconButton
        ref={toggleRef}
        label={label}
        aria-expanded={isOpen}
        onClick={toggle}
        className={cn("size-9 rounded-full focus-visible:-outline-offset-2", isOpen && "hover:bg-transparent")}
      >
        <Search />
      </IconButton>
      <div
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={cn("flex min-w-0 flex-1 items-center opacity-0 transition-opacity duration-200", isOpen && "opacity-100")}
      >
        <input
          ref={inputRef}
          type="search"
          aria-label={label}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-fg-muted [&::-webkit-search-cancel-button]:appearance-none"
        />
        {hasValue && (
          <IconButton label="Clear search" size="sm" onClick={clear} className="mr-1 rounded-full">
            <X />
          </IconButton>
        )}
      </div>
    </div>
  );
}
