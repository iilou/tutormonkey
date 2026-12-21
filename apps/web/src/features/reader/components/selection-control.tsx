"use client";

import { TextSelect } from "lucide-react";
import { type RefObject, useState } from "react";

import { Button } from "@/components/ui/button";
import type { FileType, ReaderPassage } from "@/types/api";
import { assertNever } from "@/utils/assert-never";

import { pageOfNode } from "../utils/pdf-pages";
import { slideOfNode } from "../utils/slide-pages";

export function SelectionControl({
  content,
  mode = "text",
  onCapture,
}: {
  content: RefObject<HTMLElement | null>;
  mode?: FileType;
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
    const captured = readSelection(mode, root, range, text);
    if (captured === null) {
      setMessage("Select text in the document first.");
      return;
    }
    setMessage(onCapture(captured.passage) ?? captured.confirmation);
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

type CapturedSelection = { passage: ReaderPassage; confirmation: string };

function readSelection(mode: FileType, root: HTMLElement, range: Range, text: string): CapturedSelection | null {
  switch (mode) {
    case "slides": {
      const slide = slideOfNode(range.startContainer);
      if (slide === null) {
        return null;
      }
      return { passage: { kind: "slide", slide, text }, confirmation: `Captured selection on slide ${slide}.` };
    }
    case "pdf": {
      const page = pageOfNode(range.startContainer);
      if (page === null) {
        return null;
      }
      return { passage: { kind: "pdf", page, text }, confirmation: `Captured selection on page ${page}.` };
    }
    case "text": {
      const prefix = range.cloneRange();
      prefix.setStart(root, 0);
      prefix.setEnd(range.startContainer, range.startOffset);
      const start = prefix.toString().length;
      const end = start + text.length;
      return { passage: { kind: "text", start, end, text }, confirmation: `Captured text at offsets ${start}–${end}.` };
    }
    default:
      return assertNever(mode);
  }
}
