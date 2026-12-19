"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import type { FormEvent, RefObject } from "react";

import { Button, IconButton } from "@/components/ui/button";
import { ControlTray, ControlTrayDivider } from "@/components/ui/control-tray";
import { Keycap } from "@/components/ui/keycap";

type FindBarProps = {
  inputId: string;
  label: string;
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (query: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  hasMatches: boolean;
  onPrevious: () => void;
  onNext: () => void;
  status: string;
  currentKeycap: string | null;
};

export function FindBar({
  inputId,
  label,
  inputRef,
  query,
  onQueryChange,
  onSubmit,
  hasMatches,
  onPrevious,
  onNext,
  status,
  currentKeycap,
}: FindBarProps) {
  return (
    <ControlTray isFloating className="max-w-full flex-wrap justify-center">
      <form onSubmit={onSubmit} className="flex min-w-0 items-center gap-1">
        <label htmlFor={inputId} className="sr-only">
          {label}
        </label>
        <input
          id={inputId}
          ref={inputRef}
          type="search"
          placeholder={label}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          className="h-8 w-44 min-w-0 rounded-full bg-transparent px-3 text-sm text-fg placeholder:text-fg-muted hover:bg-hover focus-visible:bg-hover focus-visible:ring-2 focus-visible:ring-accent"
        />
        <Button type="submit" variant="ghost" size="sm" isMono>
          find
        </Button>
      </form>
      {hasMatches && (
        <>
          <ControlTrayDivider />
          <IconButton label="Previous match" size="sm" onClick={onPrevious}>
            <ChevronUp />
          </IconButton>
          <IconButton label="Next match" size="sm" onClick={onNext}>
            <ChevronDown />
          </IconButton>
        </>
      )}
      {status && (
        <p role="status" className="px-2 text-xs text-fg-muted">
          {status}
          {currentKeycap && <Keycap className="ml-1.5">{currentKeycap}</Keycap>}
        </p>
      )}
    </ControlTray>
  );
}
