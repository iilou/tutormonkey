"use client";

import { type FormEvent, type RefObject, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { fieldStyles } from "@/components/ui/input";
import { cn } from "@/utils/cn";

import type { SlideDeck } from "../hooks/use-slide-deck";

const HIGHLIGHT_NAME = "slide-match";

export function SlideSearch({ deck, slide, goToSlide, stage, inputRef }: {
  deck: SlideDeck;
  slide: number;
  goToSlide: (slide: number) => void;
  stage: RefObject<HTMLElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<number[]>([]);
  const [status, setStatus] = useState("");

  useEffect(() => () => clearHighlights(deck), [deck]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearHighlights(deck);
    const term = query.trim();
    if (!term) {
      setMatches([]);
      setStatus("");
      return;
    }

    const slideResults = deck.viewer.searchText(term);
    const found = matchingSlides(slideResults.map((result) => result.slideIndex + 1), deck.notes, term);
    setMatches(found);
    setStatus(found.length === 1 ? "1 matching slide" : `${found.length} matching slides`);
    if (found.length === 0) {
      return;
    }
    for (const result of slideResults) {
      void deck.viewer.highlightSearchResult(result);
    }
    highlightNotes(stage.current, term);
    goToSlide(found.find((number) => number >= slide) ?? found[0]);
  }

  function changeQuery(value: string) {
    clearHighlights(deck);
    setQuery(value);
    setMatches([]);
    setStatus("");
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <form onSubmit={search} className="flex min-w-0 items-center gap-2">
        <label htmlFor="slide-search" className="sr-only">Find in slides</label>
        <input
          id="slide-search"
          ref={inputRef}
          type="search"
          placeholder="Find in slides"
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          className={cn(fieldStyles, "w-44 min-w-0")}
        />
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      {matches.length > 0 && (
        <>
          <Button variant="ghost" onClick={() => goToSlide(matches.findLast((number) => number < slide) ?? matches.at(-1)!)}>
            Previous match
          </Button>
          <Button variant="ghost" onClick={() => goToSlide(matches.find((number) => number > slide) ?? matches[0])}>
            Next match
          </Button>
        </>
      )}
      {status && <p role="status" className="text-fg-muted">{status}</p>}
    </div>
  );
}

function matchingSlides(slideMatches: number[], notes: string[], term: string) {
  const lowerTerm = term.toLowerCase();
  const found = new Set(slideMatches);
  notes.forEach((text, index) => {
    if (text.toLowerCase().includes(lowerTerm)) {
      found.add(index + 1);
    }
  });
  return [...found].sort((a, b) => a - b);
}

function highlightNotes(stage: HTMLElement | null, term: string) {
  if (!stage || typeof Highlight === "undefined") {
    return;
  }
  const highlight = new Highlight();
  const lowerTerm = term.toLowerCase();
  for (const block of stage.querySelectorAll("[data-slide-notes] p:last-child")) {
    const node = block.firstChild;
    if (!(node instanceof Text)) {
      continue;
    }
    const text = node.data.toLowerCase();
    for (let start = text.indexOf(lowerTerm); start !== -1; start = text.indexOf(lowerTerm, start + 1)) {
      const range = new Range();
      range.setStart(node, start);
      range.setEnd(node, start + term.length);
      highlight.add(range);
    }
  }
  CSS.highlights?.set(HIGHLIGHT_NAME, highlight);
}

function clearHighlights(deck: SlideDeck) {
  deck.viewer.clearSearchHighlights();
  CSS.highlights?.delete(HIGHLIGHT_NAME);
}
