import { render } from "@testing-library/react";
import { useRef } from "react";

import { useSteadyTop } from "../hooks/use-steady-top";

const VIEW_TOP = 100;

class IdleResizeObserver {
  observe() {}
  disconnect() {}
}

beforeAll(() => vi.stubGlobal("ResizeObserver", IdleResizeObserver));
afterAll(() => vi.unstubAllGlobals());

function Card({ step }: { step: string }) {
  const card = useRef<HTMLElement>(null);
  useSteadyTop(card, step);
  return (
    <div data-testid="area" style={{ overflowY: "auto", flexDirection: "column-reverse" }}>
      <section ref={card} aria-label="Quiz" />
    </div>
  );
}

function renderCard(cardTop: number, isInUse = true) {
  const { rerender, getByTestId, getByLabelText } = render(<Card step="question-1 open" />);
  const area = getByTestId("area");
  const card = getByLabelText("Quiz");
  let height = 0;
  Object.defineProperty(card, "offsetHeight", { get: () => height });
  area.getBoundingClientRect = () => new DOMRect(0, VIEW_TOP, 300, 400);
  card.getBoundingClientRect = () => new DOMRect(0, cardTop, 300, height);
  card.scrollIntoView = vi.fn();
  if (isInUse) {
    card.click();
  }
  function moveTo(step: string, nextHeight: number) {
    height = nextHeight;
    rerender(<Card step={step} />);
  }
  return { area, card, moveTo };
}

test("a card that grows keeps its top edge where it was", () => {
  const { area, card, moveTo } = renderCard(150);

  moveTo("question-1 answered", 80);

  expect(area.scrollTop).toBe(-80);
  expect(card.scrollIntoView).not.toHaveBeenCalled();
});

test("a card nobody has touched leaves the scroll position alone", () => {
  const { area, moveTo } = renderCard(150, false);

  moveTo("question-1 answered", 80);

  expect(area.scrollTop).toBe(0);
});

test("a card that shrinks stays put when the browser has already moved the scroll", () => {
  const { area, moveTo } = renderCard(150);
  moveTo("question-1 answered", 80);

  area.scrollTop = -30;
  moveTo("question-1 done", 30);

  expect(area.scrollTop).toBe(-30);
});

test("a new question brings a hidden top edge back into view", () => {
  const { card, moveTo } = renderCard(40);

  moveTo("question-2 open", 200);

  expect(card.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: "start" });
});
