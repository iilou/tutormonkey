"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";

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
          className="field w-42 min-w-0 placeholder:text-muted-foreground"
        />
        <button className="button button-secondary">Search</button>
      </form>
      {matches.length > 0 && (
        <>
          <button type="button" className="button button-secondary"
            onClick={() => goToPage(matches.findLast((number) => number < page) ?? matches.at(-1)!)}>
            Previous match
          </button>
          <button type="button" className="button button-secondary"
            onClick={() => goToPage(matches.find((number) => number > page) ?? matches[0])}>
            Next match
          </button>
        </>
      )}
      {status && <p role="status" className="text-sm">{status}</p>}
    </div>
  );
}
