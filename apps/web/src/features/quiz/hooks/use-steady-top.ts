import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

type Position = {
  height: number;
  scrollTop: number;
  isInUse: boolean;
};

export function useSteadyTop(card: RefObject<HTMLElement | null>, step: string) {
  const position = useRef<Position | null>(null);

  useLayoutEffect(() => {
    const element = card.current;
    if (!element) {
      return;
    }
    const scrollArea = findReversedScrollArea(element);
    if (!scrollArea) {
      return;
    }
    holdTop(element, scrollArea, position);
    if (position.current?.isInUse && topOf(element) < topOf(scrollArea)) {
      element.scrollIntoView({ block: "start" });
    }
  }, [card, step]);

  useEffect(() => {
    const element = card.current;
    if (!element) {
      return;
    }
    const scrollArea = findReversedScrollArea(element);
    if (!scrollArea) {
      return;
    }
    function rememberScroll() {
      if (position.current && scrollArea) {
        position.current.scrollTop = scrollArea.scrollTop;
      }
    }
    function startHolding() {
      if (position.current) {
        position.current.isInUse = true;
      }
    }
    const observer = new ResizeObserver(() => holdTop(element, scrollArea, position));
    observer.observe(element);
    scrollArea.addEventListener("scroll", rememberScroll, { passive: true });
    element.addEventListener("click", startHolding, true);
    return () => {
      element.removeEventListener("click", startHolding, true);
      observer.disconnect();
      scrollArea.removeEventListener("scroll", rememberScroll);
    };
  }, [card]);
}

function holdTop(element: HTMLElement, scrollArea: HTMLElement, position: RefObject<Position | null>) {
  const height = element.offsetHeight;
  const last = position.current ?? { height, scrollTop: scrollArea.scrollTop, isInUse: false };
  const isAboveView = element.getBoundingClientRect().bottom <= topOf(scrollArea);
  if (last.isInUse && height !== last.height && !isAboveView) {
    scrollArea.scrollTop = last.scrollTop - (height - last.height);
  }
  position.current = { ...last, height, scrollTop: scrollArea.scrollTop };
}

function topOf(element: HTMLElement) {
  return element.getBoundingClientRect().top;
}

function findReversedScrollArea(element: HTMLElement) {
  let parent = element.parentElement;
  while (parent) {
    const { overflowY, flexDirection } = getComputedStyle(parent);
    if (overflowY === "auto" && flexDirection === "column-reverse") {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}
