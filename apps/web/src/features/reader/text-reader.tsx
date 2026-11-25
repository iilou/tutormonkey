"use client";

import { useLayoutEffect, useRef } from "react";

import { excerpt, type ReaderLocation, type ReaderPassage } from "@/features/reader/reader-context";
import { SelectionControl } from "@/features/reader/selection-control";

function characterRect(range: Range, node: Text, offset: number) {
  range.setStart(node, offset);
  range.setEnd(node, offset + 1);
  return range.getBoundingClientRect();
}

export function TextReader({ text, initialOffset, onOffsetChange, onCapture, onContextChange, sourceJump }: {
  text: string;
  initialOffset: number;
  onOffsetChange: (offset: number) => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  sourceJump: Extract<ReaderLocation, { kind: "text" }> | null;
}) {
  const content = useRef<HTMLPreElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const lastScrollTop = useRef(0);
  const lastOffset = useRef(initialOffset);
  const handledJump = useRef<typeof sourceJump>(null);
  const viewportWidth = useRef(0);

  useLayoutEffect(() => {
    const container = viewport.current;
    const node = content.current?.firstChild;
    if (!container || !(node instanceof Text)) {
      return;
    }
    function restore() {
      if (!container || !(node instanceof Text)) return;
      scrollToOffset(container, node, Math.min(node.length, lastOffset.current));
      viewportWidth.current = container.clientWidth;
      lastScrollTop.current = container.scrollTop;
      onContextChange(excerpt(text, visibleOffset(container, node)));
    }
    restore();
    // Opening the chat column can rewrap the document above the viewport.
    const observer = new ResizeObserver(() => {
      if (container.clientWidth !== viewportWidth.current) restore();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [text, onContextChange]);

  useLayoutEffect(() => {
    if (!sourceJump || handledJump.current === sourceJump) return;
    handledJump.current = sourceJump;
    const container = viewport.current;
    const node = content.current?.firstChild;
    if (!container || !(node instanceof Text) || sourceJump.end > node.length) return;
    scrollToOffset(container, node, sourceJump.start);
    lastScrollTop.current = container.scrollTop;
    const offset = visibleOffset(container, node);
    lastOffset.current = offset;
    onOffsetChange(offset);
    onContextChange(excerpt(text, offset));
    container.focus({ preventScroll: true });
    container.scrollIntoView({ block: "nearest" });
  }, [sourceJump, text, onContextChange, onOffsetChange]);

  function captureScroll() {
    const container = viewport.current;
    const node = content.current?.firstChild;
    if (!container || !(node instanceof Text) || container.clientWidth !== viewportWidth.current
      || container.scrollTop === lastScrollTop.current) {
      return;
    }
    lastScrollTop.current = container.scrollTop;
    const offset = visibleOffset(container, node);
    lastOffset.current = offset;
    onOffsetChange(offset);
    onContextChange(excerpt(text, offset));
  }

  return (
    <div className="space-y-3">
      <SelectionControl content={content} onCapture={onCapture} />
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

function scrollToOffset(container: HTMLElement, node: Text, offset: number) {
  if (!offset) {
    container.scrollTop = 0;
  } else if (offset === node.length) {
    container.scrollTop = container.scrollHeight;
  } else {
    const line = characterRect(document.createRange(), node, offset);
    container.scrollTop += line.top - container.getBoundingClientRect().top - container.clientTop;
  }
}

function visibleOffset(container: HTMLElement, node: Text) {
  if (container.scrollTop === 0) return 0;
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
  return low;
}
