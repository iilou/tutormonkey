import { type RefObject, useEffect, useRef, useState } from "react";

import type { FileType, ReaderPassage } from "@/types/api";
import { assertNever } from "@/utils/assert-never";

import { pageOfNode } from "../utils/pdf-pages";
import { slideOfNode } from "../utils/slide-pages";

export function useTextSelection(content: RefObject<HTMLElement | null>, mode: FileType) {
  const [passage, setPassage] = useState<ReaderPassage | null>(null);
  const isHeld = useRef(false);

  useEffect(() => {
    function followSelection() {
      if (!isHeld.current) {
        setPassage(readSelection(content.current, mode));
      }
    }
    function letGo() {
      isHeld.current = false;
    }
    document.addEventListener("selectionchange", followSelection);
    document.addEventListener("pointerdown", letGo, true);
    return () => {
      document.removeEventListener("selectionchange", followSelection);
      document.removeEventListener("pointerdown", letGo, true);
    };
  }, [content, mode]);

  function hold() {
    isHeld.current = true;
  }

  function release() {
    isHeld.current = false;
    setPassage(readSelection(content.current, mode));
  }

  return { passage, hold, release };
}

function readSelection(content: HTMLElement | null, mode: FileType): ReaderPassage | null {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!content || !range || range.collapsed || !content.contains(range.commonAncestorContainer)) {
    return null;
  }
  const text = range.toString();
  if (!text.trim()) {
    return null;
  }
  switch (mode) {
    case "slides": {
      const slide = slideOfNode(range.startContainer);
      return slide === null ? null : { kind: "slide", slide, text };
    }
    case "pdf": {
      const page = pageOfNode(range.startContainer);
      return page === null ? null : { kind: "pdf", page, text };
    }
    default:
      return assertNever(mode);
  }
}
