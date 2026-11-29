"use client";

import { type RefObject, useState } from "react";

import type { ReaderPassage } from "@/types/api";

export function SelectionControl({
  content,
  page,
  onCapture,
}: {
  content: RefObject<HTMLElement | null>;
  page?: number;
  onCapture: (passage: ReaderPassage) => string | undefined;
}) {
  const [message, setMessage] = useState("");

  function capture() {
    const domSelection = window.getSelection();
    const root = content.current;
    const range = domSelection?.rangeCount ? domSelection.getRangeAt(0) : null;
    if (!root || !range || range.collapsed || !root.contains(range.commonAncestorContainer)) {
      setMessage("Select text in the document first.");
      return;
    }

    const text = range.toString();
    if (!text.trim()) {
      setMessage("Select text in the document first.");
      return;
    }
    if (page !== undefined) {
      setMessage(onCapture({ kind: "pdf", page, text }) ?? `Captured selection on page ${page}.`);
      return;
    }
    const prefix = range.cloneRange();
    prefix.setStart(root, 0);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length;
    const end = start + text.length;
    setMessage(onCapture({ kind: "text", start, end, text }) ?? `Captured text at offsets ${start}–${end}.`);
  }

  return (
    <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
      <button
        type="button"
        className="button pointer-events-auto min-h-8 bg-background/85 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        onMouseDown={(event) => event.preventDefault()}
        onClick={capture}
      >
        Capture selection
      </button>
      {message && <p role="status" className="rounded bg-background/85 px-2 py-1 text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}
