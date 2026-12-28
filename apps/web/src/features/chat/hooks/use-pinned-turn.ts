import { type RefObject, useEffect, useState } from "react";

import { findPinnedTurnId, type TurnBox } from "../utils/pinned-turn";

type PinnedTurnOptions = {
  frame: RefObject<HTMLElement | null>;
  scrollArea: RefObject<HTMLElement | null>;
};

export function usePinnedTurn({ frame, scrollArea }: PinnedTurnOptions) {
  const [pinnedTurnId, setPinnedTurnId] = useState<string | null>(null);

  useEffect(() => {
    const area = scrollArea.current;
    const content = area?.firstElementChild;
    if (!area || !content) {
      return;
    }
    function update() {
      const viewTop = frame.current?.getBoundingClientRect().top ?? 0;
      setPinnedTurnId(findPinnedTurnId(measureTurns(area), viewTop));
    }
    const sizeObserver = new ResizeObserver(update);
    sizeObserver.observe(area);
    sizeObserver.observe(content);
    area.addEventListener("scroll", update, { passive: true });
    return () => {
      sizeObserver.disconnect();
      area.removeEventListener("scroll", update);
    };
  }, [frame, scrollArea]);

  function showPinnedTurn() {
    const turn = findTurns(scrollArea.current).find((element) => element.dataset.turn === pinnedTurnId);
    turn?.scrollIntoView({ block: "start" });
    turn?.focus({ preventScroll: true });
  }

  return { pinnedTurnId, showPinnedTurn };
}

function measureTurns(scrollArea: HTMLElement | null): TurnBox[] {
  return findTurns(scrollArea).flatMap((turn) => {
    const question = turn.querySelector("[data-turn-question]");
    if (!question) {
      return [];
    }
    return {
      id: turn.dataset.turn ?? "",
      get questionBottom() {
        return question.getBoundingClientRect().bottom;
      },
      bottom: turn.getBoundingClientRect().bottom,
    };
  });
}

function findTurns(scrollArea: HTMLElement | null) {
  return Array.from(scrollArea?.querySelectorAll<HTMLElement>("[data-turn]") ?? []);
}
