import { type RefObject, useEffect, useState } from "react";

const READER_SCROLL = "[data-reader-scroll]";
const TOUCH_SCREEN_QUERY = "(pointer: coarse)";
const FINGER_JITTER_PX = 4;
const MIDDLE_BUTTON = 1;
const SCROLL_KEYS = new Set([" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"]);
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

export function useHeaderHiding(frame: RefObject<HTMLElement | null>) {
  const [isHidden, setIsHidden] = useState(false);

  useEffect(() => {
    const element = frame.current;
    if (!element) {
      return;
    }
    const controller = new AbortController();
    const listening = { signal: controller.signal, passive: true, capture: true };
    let isScrollingByHand = false;
    let lastTop = 0;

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
        setIsHidden(false);
      }
    }

    function followScroll(event: Event) {
      if (!isReaderScroll(event.target)) {
        return;
      }
      const top = settledScrollTop(event.target);
      const moved = top - lastTop;
      const isAtTop = top === 0;
      if (Math.abs(moved) < FINGER_JITTER_PX && !isAtTop) {
        return;
      }
      lastTop = top;
      if (isAtTop) {
        setIsHidden(false);
      } else if (isScrollingByHand) {
        setIsHidden(moved > 0 && isTouchScreen());
      }
    }

    function showHeader() {
      isScrollingByHand = false;
      setIsHidden(false);
    }

    function followFocus(event: FocusEvent) {
      if (!isInsideReader(event.target)) {
        setIsHidden(false);
      }
    }

    element.addEventListener("wheel", followGesture, listening);
    element.addEventListener("touchmove", followGesture, listening);
    element.addEventListener("pointerdown", followPointer, listening);
    element.addEventListener("keydown", followKey, listening);
    element.addEventListener("scroll", followScroll, listening);
    element.addEventListener("click", showHeader, listening);
    element.addEventListener("focusin", followFocus, listening);
    return () => controller.abort();
  }, [frame]);

  return isHidden;
}

function isReaderScroll(target: EventTarget | null): target is HTMLElement {
  return target instanceof HTMLElement && target.matches(READER_SCROLL);
}

function isInsideReader(target: EventTarget | null) {
  return target instanceof Element && target.closest(READER_SCROLL) !== null;
}

function isTouchScreen() {
  return window.matchMedia(TOUCH_SCREEN_QUERY).matches;
}

// iOS reports positions past either end while the page bounces back.
function settledScrollTop(element: HTMLElement) {
  const furthest = element.scrollHeight - element.clientHeight;
  return Math.max(0, Math.min(element.scrollTop, furthest));
}
