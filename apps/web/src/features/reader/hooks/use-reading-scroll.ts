import { type RefObject, useEffect, useState } from "react";

const READER_SCROLL = "[data-reader-scroll]";
const MIDDLE_BUTTON = 1;
const SCROLL_KEYS = new Set([" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"]);
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

export function useReadingScroll(frame: RefObject<HTMLElement | null>) {
  const [isReading, setIsReading] = useState(false);

  useEffect(() => {
    const element = frame.current;
    if (!element) {
      return;
    }
    const controller = new AbortController();
    const listening = { signal: controller.signal, passive: true, capture: true };
    let isScrollingByHand = false;

    function followGesture(event: Event) {
      isScrollingByHand = isInsideReader(event.target);
    }

    function followPointer(event: PointerEvent) {
      const isMiddleClickScroll = event.button === MIDDLE_BUTTON && isInsideReader(event.target);
      isScrollingByHand = isReaderScroll(event.target) || isMiddleClickScroll;
    }

    function followKey(event: KeyboardEvent) {
      if (MODIFIER_KEYS.has(event.key)) {
        return;
      }
      isScrollingByHand = isInsideReader(event.target) && SCROLL_KEYS.has(event.key);
      if (!isScrollingByHand) {
        setIsReading(false);
      }
    }

    function followScroll(event: Event) {
      if (!isReaderScroll(event.target)) {
        return;
      }
      const isAtTop = event.target.scrollTop <= 0;
      if (isAtTop) {
        setIsReading(false);
      } else if (isScrollingByHand) {
        setIsReading(true);
      }
    }

    function stopReading() {
      isScrollingByHand = false;
      setIsReading(false);
    }

    function followFocus(event: FocusEvent) {
      if (!isInsideReader(event.target)) {
        setIsReading(false);
      }
    }

    element.addEventListener("wheel", followGesture, listening);
    element.addEventListener("touchmove", followGesture, listening);
    element.addEventListener("pointerdown", followPointer, listening);
    element.addEventListener("keydown", followKey, listening);
    element.addEventListener("scroll", followScroll, listening);
    element.addEventListener("click", stopReading, listening);
    element.addEventListener("focusin", followFocus, listening);
    return () => controller.abort();
  }, [frame]);

  return isReading;
}

function isReaderScroll(target: EventTarget | null): target is HTMLElement {
  return target instanceof HTMLElement && target.matches(READER_SCROLL);
}

function isInsideReader(target: EventTarget | null) {
  return target instanceof Element && target.closest(READER_SCROLL) !== null;
}
