"use client";

import { useLayoutEffect, useRef } from "react";

import { SelectionControl } from "@/features/reader/selection-control";

function characterRect(range: Range, node: Text, offset: number) {
  range.setStart(node, offset);
  range.setEnd(node, offset + 1);
  return range.getBoundingClientRect();
}

export function TextReader({ text, initialOffset, onOffsetChange }: {
  text: string;
  initialOffset: number;
  onOffsetChange: (offset: number) => void;
}) {
  const content = useRef<HTMLPreElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const lastScrollTop = useRef(0);
  const startingOffset = useRef(initialOffset);

  useLayoutEffect(() => {
    const container = viewport.current;
    const node = content.current?.firstChild;
    if (!container || !(node instanceof Text) || !startingOffset.current) {
      return;
    }
    const offset = Math.min(node.length, startingOffset.current);
    if (offset === node.length) {
      container.scrollTop = container.scrollHeight;
    } else {
      const range = document.createRange();
      const line = characterRect(range, node, offset);
      container.scrollTop += line.top - container.getBoundingClientRect().top - container.clientTop;
    }
    lastScrollTop.current = container.scrollTop;
  }, []);

  function captureScroll() {
    const container = viewport.current;
    const node = content.current?.firstChild;
    if (!container || !(node instanceof Text) || container.scrollTop === lastScrollTop.current) {
      return;
    }
    lastScrollTop.current = container.scrollTop;
    if (container.scrollTop === 0) {
      onOffsetChange(0);
      return;
    }

    const range = document.createRange();
    const top = container.getBoundingClientRect().top + container.clientTop;
    let low = 0;
    let high = node.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (characterRect(range, node, middle).bottom <= top) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    onOffsetChange(low);
  }

  return (
    <div className="space-y-3">
      <SelectionControl content={content} />
      <div
        ref={viewport}
        onScroll={captureScroll}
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
