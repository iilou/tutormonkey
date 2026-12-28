"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";

import { findPdfMatches, normalizeQuery, readPdfPageText } from "../utils/pdf-matches";
import { FindBar } from "./find-bar";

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
    const { found, unreadable } = await searchPages(document, term, controller.signal);
    if (controller.signal.aborted) {
      return;
    }
    setMatches(found);
    setStatus(describeSearch(found.length, unreadable, document.numPages));
    if (found.length > 0) {
      highlight(term);
      goToPage(found.find((number) => number >= page) ?? found[0]);
    }
  }

  function changeQuery(value: string) {
    active.current?.abort();
    setQuery(value);
    setMatches([]);
    setStatus("");
    highlight("");
  }

  let currentKeycap: string | null = null;
  if (matches.includes(page)) {
    currentKeycap = `p ${page}`;
  }

  return (
    <FindBar
      inputId="pdf-search"
      label="Find in PDF"
      inputRef={inputRef}
      query={query}
      onQueryChange={changeQuery}
      onSubmit={search}
      hasMatches={matches.length > 0}
      onPrevious={() => goToPage(matches.findLast((number) => number < page) ?? matches.at(-1)!)}
      onNext={() => goToPage(matches.find((number) => number > page) ?? matches[0])}
      status={status}
      currentKeycap={currentKeycap}
    />
  );
}

async function searchPages(document: PDFDocumentProxy, term: string, signal: AbortSignal) {
  const found: number[] = [];
  let unreadable = 0;
  for (let number = 1; number <= document.numPages && !signal.aborted; number++) {
    const text = await readPdfPageText(document, number).catch(() => null);
    if (text === null) {
      unreadable += 1;
    } else if (!findPdfMatches(text, term).next().done) {
      found.push(number);
    }
  }
  return { found, unreadable };
}

function describeSearch(matching: number, unreadable: number, total: number) {
  if (unreadable === total) {
    return "Couldn’t search this PDF.";
  }
  const status = matching === 1 ? "1 matching page" : `${matching} matching pages`;
  if (unreadable === 0) {
    return status;
  }
  const skipped = unreadable === 1 ? "1 page" : `${unreadable} pages`;
  return `${status}, ${skipped} couldn’t be read`;
}
