"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { fieldStyles } from "@/components/ui/input";
import { cn } from "@/utils/cn";

import { findPdfMatches, normalizeQuery, readPdfPageText } from "../utils/pdf-matches";

export function PdfSearch({
  document,
  page,
  goToPage,
  highlight,
  inputRef,
}: {
  document: PDFDocumentProxy;
  page: number;
  goToPage: (page: number) => void;
  highlight: (query: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<number[]>([]);
  const [status, setStatus] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    active.current?.abort();
    const term = normalizeQuery(query);
    setMatches([]);
    highlight("");
    if (!term) {
      setStatus("");
      return;
    }

    const controller = new AbortController();
    active.current = controller;
    setStatus("Searching…");
    const found: number[] = [];
    try {
      for (let number = 1; number <= document.numPages; number++) {
        const text = await readPdfPageText(document, number);
        if (controller.signal.aborted) {
          return;
        }
        if (!findPdfMatches(text, term).next().done) {
          found.push(number);
        }
      }
      setMatches(found);
      setStatus(found.length === 1 ? "1 matching page" : `${found.length} matching pages`);
      if (found.length > 0) {
        highlight(term);
        goToPage(found.find((number) => number >= page) ?? found[0]);
      }
    } catch {
      if (!controller.signal.aborted) {
        setStatus("Couldn’t search this PDF.");
      }
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <form onSubmit={search} className="flex min-w-0 items-center gap-2">
        <label htmlFor="pdf-search" className="sr-only">Find in PDF</label>
        <input
          id="pdf-search"
          ref={inputRef}
          type="search"
          placeholder="Find in PDF"
          value={query}
          onChange={(event) => {
            active.current?.abort();
            setQuery(event.target.value);
            setMatches([]);
            setStatus("");
            highlight("");
          }}
          className={cn(fieldStyles, "w-44 min-w-0")}
        />
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      {matches.length > 0 && (
        <>
          <Button variant="ghost" onClick={() => goToPage(matches.findLast((number) => number < page) ?? matches.at(-1)!)}>
            Previous match
          </Button>
          <Button variant="ghost" onClick={() => goToPage(matches.find((number) => number > page) ?? matches[0])}>
            Next match
          </Button>
        </>
      )}
      {status && <p role="status" className="text-fg-muted">{status}</p>}
    </div>
  );
}
