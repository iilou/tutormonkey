"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import type { FormEvent, RefObject } from "react";

import { Button, IconButton } from "@/components/ui/button";
import { Surface, SurfaceDivider } from "@/components/ui/surface";
import { Input } from "@/components/ui/input";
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
    <Surface variant="floating" isRow padding="xs" className="max-w-full flex-wrap justify-center">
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
          className="w-44"
        />
        <Button type="submit" variant="ghost" size="sm" className="rounded-control">
          Find
        </Button>
      </form>
      {hasMatches && (
        <>
          <SurfaceDivider />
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
    </Surface>
  );
}
