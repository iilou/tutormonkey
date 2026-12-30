"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import type { FormEvent, RefObject } from "react";

import { Button } from "@/components/ui/button";
import { SurfaceDivider } from "@/components/ui/surface";
import { Input } from "@/components/ui/input";
import { Keycap } from "@/components/ui/keycap";

import { DockButton } from "./dock-button";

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
    <div className="dock-surface flex max-w-full flex-wrap items-center justify-center gap-1 rounded-3xl p-1">
      <form onSubmit={onSubmit} className="flex min-w-0 items-center gap-1">
        <label htmlFor={inputId} className="sr-only">
          {label}
        </label>
        <Input
          variant="bare"
          id={inputId}
          ref={inputRef}
          type="search"
          placeholder={label}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          className="w-44 rounded-full focus-visible:ring-0 [&::-webkit-search-cancel-button]:appearance-none"
        />
        <Button type="submit" variant="ghost" size="sm" className="rounded-full">
          Find
        </Button>
      </form>
      {hasMatches && (
        <>
          <SurfaceDivider />
          <DockButton label="Previous match" onClick={onPrevious}>
            <ChevronUp />
          </DockButton>
          <DockButton label="Next match" onClick={onNext}>
            <ChevronDown />
          </DockButton>
        </>
      )}
      {status && (
        <p role="status" className="px-3 text-xs text-fg-muted">
          {status}
          {currentKeycap && <Keycap className="ml-1.5">{currentKeycap}</Keycap>}
        </p>
      )}
    </div>
  );
}
