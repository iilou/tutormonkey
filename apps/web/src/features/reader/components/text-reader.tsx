"use client";

import { useLayoutEffect, useRef } from "react";

import { excerpt } from "../utils/reader-excerpt";
import type { ApplyReaderJump } from "../utils/reader-jump";
import { SelectionControl } from "./selection-control";
import type { ReaderPassage } from "@/types/api";

function characterRect(range: Range, node: Text, offset: number) {
  range.setStart(node, offset);
  range.setEnd(node, offset + 1);
  return range.getBoundingClientRect();
}

export function TextReader({
  text, initialOffset, onOffsetChange, onCapture, onContextChange, jump, applyJump,
}: {
  text: string;
  initialOffset: number;
  onOffsetChange: (offset: number) => void;
  onCapture: (passage: ReaderPassage) => string | undefined;
  onContextChange: (passage: ReaderPassage | null) => void;
  jump: { offset: number; end?: number } | null;
  applyJump: ApplyReaderJump;
}) {
  const content = useRef<HTMLPreElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const lastScrollTop = useRef(0);
  const lastOffset = useRef(initialOffset);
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
    const observer = new ResizeObserver(() => {
      if (container.clientWidth !== viewportWidth.current) restore();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [text, onContextChange]);

  useLayoutEffect(() => {
    if (!jump) return;
    applyJump(jump, () => {
      const container = viewport.current;
      const node = content.current?.firstChild;
      const end = jump.end ?? jump.offset;
      if (!container || !(node instanceof Text) || !Number.isSafeInteger(jump.offset)
        || !Number.isSafeInteger(end) || jump.offset < 0 || jump.offset > end || end > node.length) return null;

      const origin = visibleOffset(container, node);
      scrollToOffset(container, node, jump.offset);
      lastScrollTop.current = container.scrollTop;
      const offset = visibleOffset(container, node);
      lastOffset.current = offset;
      onContextChange(excerpt(text, offset));
      container.focus({ preventScroll: true });
      container.scrollIntoView({ block: "nearest" });
      return { offset: origin };
    });
  }, [applyJump, jump, text, onContextChange]);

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
    <div className="flex min-h-0 flex-1 flex-col items-center gap-3 px-3 py-4 sm:px-6 sm:pt-6">
      <div
        ref={viewport}
        onScroll={captureScroll}
        role="region"
        aria-label="Text document"
        tabIndex={0}
        className="document-page min-h-24 w-full max-w-[700px] flex-1 overflow-auto bg-document px-8 py-10 text-document-fg focus-visible:outline-2 focus-visible:outline-fg-muted sm:px-12"
      >
        <pre ref={content} className="max-w-[65ch] font-sans text-base leading-relaxed wrap-anywhere whitespace-pre-wrap">{text}</pre>
      </div>
      <SelectionControl content={content} onCapture={onCapture} />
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
