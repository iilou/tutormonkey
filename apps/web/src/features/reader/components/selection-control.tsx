"use client";

import { TextSelect } from "lucide-react";
import { type RefObject, useState } from "react";

import { Button } from "@/components/ui/button";
import type { ReaderPassage } from "@/types/api";

import { pageOfNode } from "../utils/pdf-pages";
import { slideOfNode } from "../utils/slide-pages";

export function SelectionControl({
  content,
  mode = "text",
  onCapture,
}: {
  content: RefObject<HTMLElement | null>;
  mode?: "text" | "pdf" | "slides";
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
    if (mode === "slides") {
      const slide = slideOfNode(range.startContainer);
      if (slide === null) {
        setMessage("Select text in the document first.");
        return;
      }
      setMessage(onCapture({ kind: "slide", slide, text }) ?? `Captured selection on slide ${slide}.`);
      return;
    }
    if (mode === "pdf") {
      const page = pageOfNode(range.startContainer);
      if (page === null) {
        setMessage("Select text in the document first.");
        return;
      }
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
      <Button
        variant="tray"
        size="md"
        className="pointer-events-auto inset-shadow-lit"
        onMouseDown={(event) => event.preventDefault()}
        onClick={capture}
      >
        <TextSelect />
        Capture selection
      </Button>
      {message && (
        <p role="status" className="pointer-events-auto rounded-full bg-surface px-3 py-1 text-xs text-fg-muted ring-1 ring-line-faint">
          {message}
        </p>
      )}
    </div>
  );
}
