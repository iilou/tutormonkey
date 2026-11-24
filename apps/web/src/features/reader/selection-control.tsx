"use client";

import { type RefObject, useState } from "react";

export type CapturedSelection =
  | { kind: "pdf"; page: number; text: string }
  | { kind: "text"; start: number; end: number; text: string };

export function SelectionControl({
  content,
  page,
}: {
  content: RefObject<HTMLElement | null>;
  page?: number;
}) {
  const [selection, setSelection] = useState<CapturedSelection | null>(null);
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
    if (!text) {
      setMessage("Select text in the document first.");
      return;
    }
    if (page !== undefined) {
      setSelection({ kind: "pdf", page, text });
    } else {
      const prefix = range.cloneRange();
      prefix.setStart(root, 0);
      prefix.setEnd(range.startContainer, range.startOffset);
      const start = prefix.toString().length;
      setSelection({ kind: "text", start, end: start + text.length, text });
    }
    setMessage("");
  }

  const captured = selection?.kind === "pdf"
    ? `Captured selection on page ${selection.page}.`
    : selection
      ? `Captured text at offsets ${selection.start}–${selection.end}.`
      : "";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="rounded-md border bg-secondary px-3 py-2 text-sm"
        onMouseDown={(event) => event.preventDefault()}
        onClick={capture}
      >
        Capture selection
      </button>
      {(message || captured) && <p role="status" className="text-sm">{message || captured}</p>}
    </div>
  );
}
