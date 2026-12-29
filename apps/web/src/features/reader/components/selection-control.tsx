"use client";

import { TextSelect } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import type { FileType, ReaderPassage } from "@/types/api";
import { locationLabel } from "@/utils/locations";

import { useTextSelection } from "../hooks/use-text-selection";

const MESSAGE_SHOWN_MS = 4000;

export function SelectionControl({
  content,
  mode,
  onCapture,
}: {
  content: RefObject<HTMLElement | null>;
  mode: FileType;
  onCapture: (passage: ReaderPassage) => string | undefined;
}) {
  const { passage, hold, release } = useTextSelection(content, mode);
  const [message, setMessage] = useState<{ text: string } | null>(null);

  useEffect(() => {
    if (!message) {
      return;
    }
    const timer = setTimeout(() => setMessage(null), MESSAGE_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [message]);

  function capture(selected: ReaderPassage) {
    const problem = onCapture(selected);
    setMessage({ text: problem ?? `Captured selection on ${locationLabel(selected).toLowerCase()}.` });
    release();
  }

  if (!passage && !message) {
    return null;
  }

  return (
    <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
      {passage && (
        <Button
          className="pointer-events-auto bg-popover text-fg shadow-floating hover:bg-surface-elevated"
          onPointerDown={hold}
          onPointerCancel={release}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => capture(passage)}
        >
          <TextSelect />
          Capture selection
        </Button>
      )}
      {message && (
        <p role="status" className="pointer-events-auto rounded-full bg-popover px-3 py-1 text-xs text-fg-secondary ring-1 ring-line">
          {message.text}
        </p>
      )}
    </div>
  );
}
