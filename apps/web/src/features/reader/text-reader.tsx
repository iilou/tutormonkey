"use client";

import { useRef } from "react";

import { SelectionControl } from "@/features/reader/selection-control";

export function TextReader({ text }: { text: string }) {
  const content = useRef<HTMLPreElement>(null);

  return (
    <div className="space-y-3">
      <SelectionControl content={content} />
      <div
        role="region"
        aria-label="Text document"
        tabIndex={0}
        className="max-h-[70dvh] min-h-24 overflow-auto rounded-md border bg-background p-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <pre ref={content} className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed">{text}</pre>
      </div>
    </div>
  );
}
