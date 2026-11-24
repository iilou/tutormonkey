"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type FormEvent, useEffect, useRef, useState } from "react";

function normalize(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function PdfSearch({
  document,
  page,
  goToPage,
  highlight,
}: {
  document: PDFDocumentProxy;
  page: number;
  goToPage: (page: number) => void;
  highlight: (query: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<number[]>([]);
  const [status, setStatus] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    active.current?.abort();
    const term = normalize(query);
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
        const pdfPage = await document.getPage(number);
        const { items } = await pdfPage.getTextContent();
        if (controller.signal.aborted) {
          return;
        }
        const text = items.map((item) => "str" in item
          ? item.str + (item.hasEOL ? "\n" : "")
          : "").join("");
        if (normalize(text).includes(term)) {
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
    <div className="flex flex-wrap items-center gap-2">
      <form onSubmit={search} className="flex max-w-full flex-wrap items-center gap-2">
        <label htmlFor="pdf-search" className="text-sm">Find in PDF</label>
        <input
          id="pdf-search"
          type="search"
          value={query}
          onChange={(event) => {
            active.current?.abort();
            setQuery(event.target.value);
            setMatches([]);
            setStatus("");
            highlight("");
          }}
          className="w-42 max-w-full rounded-md border border-input bg-background px-2 py-1"
        />
        <button className="rounded-md border bg-secondary px-2 py-1 text-sm">Search</button>
      </form>
      {matches.length > 0 && (
        <>
          <button type="button" className="rounded-md border px-2 py-1 text-sm"
            onClick={() => goToPage(matches.findLast((number) => number < page) ?? matches.at(-1)!)}>
            Previous match
          </button>
          <button type="button" className="rounded-md border px-2 py-1 text-sm"
            onClick={() => goToPage(matches.find((number) => number > page) ?? matches[0])}>
            Next match
          </button>
        </>
      )}
      {status && <p role="status" className="text-sm">{status}</p>}
    </div>
  );
}
